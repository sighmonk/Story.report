import path from 'path';
import { readFileSync } from 'fs';
import { getJson } from './http.js';
import { MissingCredentialsError, SourceError, UserNotFoundError } from './errors.js';
import { createDiskCache } from './cache.js';
import { combineTagWeights } from './tag-weights.js';
import { createListen } from '../listens.js';

const API_BASE_URL = 'https://api.listenbrainz.org';
const MUSICBRAINZ_API_URL = 'https://musicbrainz.org/ws/2';
const DEEZER_API_URL = 'https://api.deezer.com';
const ITUNES_API_URL = 'https://itunes.apple.com/search';
const COVER_ART_URL = 'https://coverartarchive.org';

// `listens` returns at most 1000 entries per request and `max_ts` / `min_ts`
// cannot be combined, so a month is paged backwards on `max_ts` alone.
const PAGE_SIZE = 1000;
const MAX_PAGES = 100;
// MusicBrainz allows one request per second per client.
const MUSICBRAINZ_MIN_INTERVAL_MS = 1100;
// After repeated rate limits or outages, stop calling MusicBrainz for a while
// instead of retrying it for every artist.
const MUSICBRAINZ_COOLDOWN_MS = 5 * 60 * 1000;
const MUSICBRAINZ_FAILURE_LIMIT = 3;
// One search request can resolve several artists at once ("A" OR "B" OR ...),
// which keeps the whole tag lookup cheap even for a wide artist pool.
const MUSICBRAINZ_BATCH_SIZE = 4;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// The cloud draws from more artists than the mosaic so that a month mixes more
// than one genre; Apple is only asked for the very top ones (it rate-limits).
// 40 artists keeps a 30–50 word cloud fed for listeners with a wide genre mix.
const TAG_SOURCE_LIMIT = 40;
const APPLE_GENRE_LIMIT = 10;

// MusicBrainz user tags mix honest genres with country/demonym and collection
// noise ("british", "uk", "seen live", "favorites"); the word cloud should only
// show genre-level words, so those are dropped.
const NOISE_TAGS = new Set([
  'british', 'english', 'american', 'usa', 'us', 'uk', 'scottish', 'welsh', 'irish',
  'canadian', 'australian', 'new zealand', 'nz', 'german', 'french', 'spanish',
  'italian', 'portuguese', 'brazilian', 'mexican', 'dutch', 'belgian', 'swedish',
  'norwegian', 'finnish', 'danish', 'icelandic', 'polish', 'czech', 'slovak',
  'hungarian', 'romanian', 'bulgarian', 'greek', 'turkish', 'russian', 'ukrainian',
  'belarusian', 'lithuanian', 'latvian', 'estonian', 'croatian', 'serbian',
  'slovenian', 'bosnian', 'albanian', 'israeli', 'lebanese', 'egyptian', 'moroccan',
  'nigerian', 'ghanaian', 'kenyan', 'south african', 'indian', 'pakistani',
  'chinese', 'japanese', 'korean', 'taiwanese', 'thai', 'vietnamese', 'indonesian',
  'malaysian', 'filipino', 'philippine', 'singaporean', 'argentinian', 'chilean',
  'colombian', 'peruvian', 'venezuelan', 'cuban', 'jamaican', 'puerto rican',
  'britannique', 'francais', 'deutsch', 'espanol', 'italiano', 'norsk', 'svensk',
  'suomi', 'polski',
  'seen live', 'live', 'favorites', 'favourites', 'favorite', 'favourite', 'want',
  'wanted', 'owned', 'albums i own', 'collection', 'vinyl', 'cd', 'cassette',
  'compilation', 'spotify', 'youtube', 'itunes', 'downloaded', 'instrumental',
  'male vocalists', 'female vocalists', 'vocalists', 'vocalist',
  'duo', 'trio', 'solo', 'band', 'group', 'male', 'female',
]);

// Apple labels genres as "Hip-Hop/Rap"; MusicBrainz calls the same thing
// "hip hop". Canonicalising both means a genre is one word in the cloud.
const GENRE_ALIASES = new Map([
  ['hip hop rap', 'hip hop'],
  ['rap', 'hip hop'],
  ['r and b soul', 'r and b'],
  ['rhythm and blues', 'r and b'],
  ['rhythm and blues music', 'r and b'],
  ['rnb', 'r and b'],
  ['electronica', 'electronic'],
  ['drum n bass', 'drum and bass'],
  ['dnb', 'drum and bass'],
]);

/**
 * Lowercases a genre and applies the alias table so the same genre from two
 * providers becomes one word.
 */
export function canonicalGenreName(name) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return GENRE_ALIASES.get(base) || base;
}

/**
 * True for tags that are not genres: nationalities, countries, decades and
 * collection/vocalist tags.
 */
export function isNoiseTag(name) {
  const value = canonicalGenreName(name);
  if (!value) return true;
  if (NOISE_TAGS.has(value)) return true;
  return /^(19|20)?\d0s$/.test(value);
}

function normalizeArtistName(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Official MusicBrainz genre vocabulary (a snapshot of /ws/2/genre/all). User
// tags are only kept when they name a real genre, which drops free-form noise
// such as "warp", "japan" or "the lost generation" that no denylist could list.
const GENRE_VOCABULARY = new Set(
  JSON.parse(
    readFileSync(new URL('./musicbrainz-genres.json', import.meta.url), 'utf-8')
  ).map((name) => canonicalGenreName(name))
);

/**
 * True when a MusicBrainz user tag names a real genre.
 */
export function isGenreTag(name) {
  if (isNoiseTag(name)) return false;
  return GENRE_VOCABULARY.has(canonicalGenreName(name));
}

/**
 * Keeps the tags that name a genre, deduplicated by canonical name, heaviest
 * first. MusicBrainz' vote count (`count`) is preserved: Jamiroquai's
 * `acid jazz 11` must outrank its `disco 1`, not tie with it.
 */
export function genreTagsFromTags(tags, limit = 10) {
  const byName = new Map();
  for (const tag of tags || []) {
    const name = typeof tag === 'string' ? tag : tag?.name;
    if (!name || !isGenreTag(name)) continue;
    const key = canonicalGenreName(name);
    if (!key) continue;
    const weight = Number(tag?.count ?? tag?.weight);
    const entry = { name: String(name).trim(), weight: weight > 0 ? weight : 1 };
    const existing = byName.get(key);
    if (!existing || entry.weight > existing.weight) byName.set(key, entry);
  }
  return [...byName.values()]
    .sort((left, right) => right.weight - left.weight || left.name.localeCompare(right.name, 'en'))
    .slice(0, limit);
}

/**
 * Keeps the tags that name a genre, deduplicated and capped per artist.
 */
export function genreNamesFromTags(tags, limit = 10) {
  return genreTagsFromTags(tags, limit).map((tag) => tag.name);
}

/**
 * Search queries for an artist name: the name as written, then the lead artist
 * of a "feat." credit ("A feat. B" -> "A").
 */
export function musicbrainzSearchQueries(name) {
  const value = String(name || '').trim();
  if (!value) return [];

  const queries = [value];
  const lead = value.split(/\s+(?:feat\.?|ft\.?|featuring)\s+|,\s+/i)[0].trim();
  if (lead && lead !== value) queries.push(lead);
  return [...new Set(queries)];
}

function releaseArtworkUrl(releaseMbid) {
  return releaseMbid ? `${COVER_ART_URL}/release/${releaseMbid}/front-250` : null;
}

/**
 * Maps a ListenBrainz listen onto the shared listen model.
 *
 * `mbid_mapping` is populated by ListenBrainz's metadata cache and is the most
 * reliable identity; `additional_info` and the raw names are the fallbacks.
 */
export function normalizeListenbrainzListen(raw) {
  const metadata = raw?.track_metadata || {};
  const mapping = metadata.mbid_mapping || {};
  const additional = metadata.additional_info || {};

  const artistMbids = (mapping.artist_mbids?.length
    ? mapping.artist_mbids
    : additional.artist_mbids) || [];

  const releaseMbid = mapping.release_mbid || additional.release_mbid || null;
  const caaReleaseMbid = mapping.caa_release_mbid || releaseMbid;
  const artistName =
    metadata.artist_name ||
    mapping.artists?.[0]?.artist_credit_name ||
    additional.artist_names?.[0] ||
    '';

  return createListen({
    listenedAt: Number(raw?.listened_at),
    artist: artistName,
    artistMbids,
    album: metadata.release_name || null,
    albumMbid: releaseMbid,
    track: metadata.track_name || mapping.recording_name || '',
    trackMbid: mapping.recording_mbid || additional.recording_mbid || null,
    durationMs: additional.duration_ms ?? null,
    artworkUrl: releaseArtworkUrl(caaReleaseMbid),
  });
}

/**
 * Pages backwards through a user's listens until the requested window is
 * covered. ListenBrainz cannot combine `max_ts` with `min_ts`, so the window is
 * applied here and `max_ts` is always exclusive.
 */
export async function collectListens({
  from,
  to,
  fetchPage,
  pageSize = PAGE_SIZE,
  maxPages = MAX_PAGES,
}) {
  const listens = [];
  let maxTs = to + 1;

  for (let page = 0; page < maxPages; page += 1) {
    const batch = await fetchPage(maxTs);
    if (!batch || !batch.length) break;

    let oldest = Number.POSITIVE_INFINITY;
    for (const raw of batch) {
      const timestamp = Number(raw?.listened_at);
      if (!Number.isFinite(timestamp)) continue;
      if (timestamp < oldest) oldest = timestamp;
      if (timestamp > to || timestamp < from) continue;

      const listen = normalizeListenbrainzListen(raw);
      if (listen) listens.push(listen);
    }

    // Reached the beginning of the user's history or of the requested window.
    if (!Number.isFinite(oldest) || oldest <= from) break;
    if (batch.length < pageSize) break;
    maxTs = oldest;
  }

  return listens;
}

export function createListenbrainzSource({
  username,
  cacheDir,
  http = getJson,
  musicbrainzMinIntervalMs = MUSICBRAINZ_MIN_INTERVAL_MS,
} = {}) {
  const user = (username || '').trim();
  const cacheRoot = cacheDir || path.join(process.cwd(), '.cache');

  // Public metadata only: artwork, MusicBrainz tags and Deezer genre fallbacks.
  const artistImages = createDiskCache(cacheRoot, 'deezer-artists.json', { ttlMs: CACHE_TTL_MS });
  const artistTags = createDiskCache(cacheRoot, 'musicbrainz-artist-genres.json', { ttlMs: CACHE_TTL_MS });
  const deezerGenres = createDiskCache(cacheRoot, 'deezer-genres.json', { ttlMs: CACHE_TTL_MS });
  const itunesArtists = createDiskCache(cacheRoot, 'itunes-artists.json', { ttlMs: CACHE_TTL_MS });

  // MusicBrainz allows one request per second; repeated failures put the whole
  // endpoint on cooldown instead of being retried for every artist.
  let lastMusicbrainzRequestAt = 0;
  let musicbrainzBlockedUntil = 0;
  let musicbrainzFailures = 0;

  async function musicbrainzGet(url, params, label) {
    if (Date.now() < musicbrainzBlockedUntil) return null;

    const waitMs = lastMusicbrainzRequestAt + musicbrainzMinIntervalMs - Date.now();
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastMusicbrainzRequestAt = Date.now();

    try {
      // The batch loop does its own retry, so a single attempt is enough here.
      const { data } = await http(url, { params, label, maxAttempts: 1 });
      musicbrainzFailures = 0;
      return data;
    } catch (error) {
      if (error?.status === 429 || error?.status >= 500) {
        musicbrainzFailures += 1;
        if (musicbrainzFailures >= MUSICBRAINZ_FAILURE_LIMIT) {
          musicbrainzBlockedUntil = Date.now() + MUSICBRAINZ_COOLDOWN_MS;
        }
      }
      return null;
    }
  }

  function ensureUsername() {
    if (!user) {
      throw new MissingCredentialsError(
        'ListenBrainz needs a username — no API key is required.'
      );
    }
  }

  async function call(pathname, label) {
    ensureUsername();
    try {
      return await http(`${API_BASE_URL}${pathname}`, { label });
    } catch (error) {
      if (error.status === 404) {
        throw new UserNotFoundError(`No ListenBrainz user named "${user}".`);
      }
      if (error.status === 429) {
        throw new SourceError(
          'ListenBrainz is rate limiting this server. Try again in a few seconds.',
          'listenbrainz_rate_limited'
        );
      }
      throw error;
    }
  }

  async function deezerArtistPictures(name) {
    if (!name) return [];
    const cacheKey = name.trim().toLowerCase();
    const cached = artistImages.get(cacheKey);
    if (cached) return cached.urls || [];

    try {
      const { data } = await http(`${DEEZER_API_URL}/search/artist`, {
        params: { q: name, limit: 1 },
        label: 'Deezer artist search',
      });
      const artist = data?.data?.[0];
      if (!artist) return [];
      const urls = [artist.picture_xl, artist.picture_big, artist.picture_medium].filter(Boolean);
      if (urls.length) artistImages.set(cacheKey, { urls });
      return urls;
    } catch {
      return [];
    }
  }

  async function deezerAlbumCovers(artist, name) {
    if (!artist || !name) return [];
    try {
      const { data } = await http(`${DEEZER_API_URL}/search/album`, {
        params: { q: `${artist} ${name}`, limit: 1 },
        label: 'Deezer album search',
      });
      const album = data?.data?.[0];
      if (!album) return [];
      return [album.cover_xl, album.cover_big, album.cover_medium].filter(Boolean);
    } catch {
      return [];
    }
  }

  // One search request resolves several artists at once; hits are matched by
  // name with a confidence floor so tags do not come from the wrong artist.
  async function searchMusicbrainzArtists(queries) {
    if (!queries.length) return new Map();

    const query = queries
      .map((name) => `artist:"${String(name).replace(/"/g, '')}"`)
      .join(' OR ');
    const hits = new Map();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const data = await musicbrainzGet(
        `${MUSICBRAINZ_API_URL}/artist`,
        { query, fmt: 'json', limit: 100 },
        'MusicBrainz artist search'
      );

      if (data) {
        for (const hit of data.artists || []) {
          if ((hit?.score ?? 0) < 90) continue;
          const key = normalizeArtistName(hit.name);
          if (!hits.has(key)) hits.set(key, hit);
        }
        break;
      }

      // A busy MusicBrainz is often transient; retry the batch once.
      if (attempt === 0 && Date.now() >= musicbrainzBlockedUntil) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    }

    return hits;
  }

  /**
   * Resolves genre tags for the whole artist pool. Results are keyed by the
   * normalised artist name; "A feat. B" credits get a second pass with "A".
   */
  async function musicbrainzTagsForArtists(artists) {
    const found = new Map();
    let pending = artists.map((artist) => ({
      name: artist.name,
      query: musicbrainzSearchQueries(artist.name)[0],
    }));

    for (let pass = 0; pass < 2 && pending.length; pass += 1) {
      const unresolved = [];

      for (let index = 0; index < pending.length; index += MUSICBRAINZ_BATCH_SIZE) {
        if (Date.now() < musicbrainzBlockedUntil) break;

        const batch = pending.slice(index, index + MUSICBRAINZ_BATCH_SIZE);
        const hits = await searchMusicbrainzArtists(batch.map((item) => item.query));

        for (const item of batch) {
          const hit = hits.get(normalizeArtistName(item.query));
          if (!hit) {
            unresolved.push(item);
            continue;
          }
          found.set(normalizeArtistName(item.name), genreTagsFromTags(hit.tags));
        }
      }

      // Only "feat." credits are worth retrying, and only with the lead artist.
      pending = unresolved
        .map((item) => ({ name: item.name, query: musicbrainzSearchQueries(item.name)[1] }))
        .filter((item) => item.query);
    }

    return found;
  }

  async function deezerGenreById() {
    const cached = deezerGenres.get('list');
    if (cached) return cached.byId || {};

    try {
      const { data } = await http(`${DEEZER_API_URL}/genre`, { label: 'Deezer genres' });
      const byId = {};
      for (const genre of data?.data || []) {
        if (genre?.id !== undefined && genre?.name) byId[genre.id] = genre.name;
      }
      if (Object.keys(byId).length) deezerGenres.set('list', { byId });
      return byId;
    } catch {
      return {};
    }
  }

  // Apple's catalogue lists a broad genre for nearly every artist, which covers
  // the many acts MusicBrainz has no genres or tags for.
  async function itunesGenresForArtist(name) {
    const key = normalizeArtistName(name);
    if (!key) return [];

    const cached = itunesArtists.get(key);
    if (cached) return cached.genres || [];

    try {
      const { data } = await http(ITUNES_API_URL, {
        params: { term: name, entity: 'musicArtist', limit: 3 },
        label: 'iTunes artist search',
      });
      const hit = (data?.results || []).find(
        (result) => normalizeArtistName(result?.artistName) === key
      );
      const genre = hit?.primaryGenreName;
      // Remember "Apple does not know this artist" so a render does not ask
      // again; network failures are not cached.
      if (!genre) {
        itunesArtists.set(key, { genres: [] });
        return [];
      }

      const genres = [genre];
      itunesArtists.set(key, { genres });
      return genres;
    } catch {
      return [];
    }
  }

  // Last-resort fallback: Deezer publishes one coarse genre per album, which is
  // still better than an empty word cloud when MusicBrainz is unavailable.
  async function deezerGenresForArtist(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return [];

    const cached = deezerGenres.get(key);
    if (cached) return cached.names || [];

    try {
      const search = await http(`${DEEZER_API_URL}/search/artist`, {
        params: { q: name, limit: 1 },
        label: 'Deezer artist search',
      });
      const artistId = search.data?.data?.[0]?.id;
      if (!artistId) return [];

      const albums = await http(`${DEEZER_API_URL}/artist/${artistId}/albums`, {
        params: { limit: 10 },
        label: 'Deezer artist albums',
      });
      const genreIds = [
        ...new Set((albums.data?.data || []).map((album) => album?.genre_id).filter(Boolean)),
      ];
      const byId = await deezerGenreById();
      const names = genreIds.map((id) => byId[id]).filter(Boolean);
      if (names.length) deezerGenres.set(key, { names });
      return names;
    } catch {
      return [];
    }
  }

  /**
   * Genre tags per artist: MusicBrainz first (cached), Apple's broad genre for
   * the artists MusicBrainz has nothing for, then Deezer only when the whole
   * pool is still empty. Shared by `getTopTags` and `getArtistTags`.
   */
  async function resolveArtistGenres(targets) {
    const byArtist = new Map();

    // Values are `{ name, weight }`: the MusicBrainz vote count is kept, and the
    // Apple/Deezer fallbacks count as one vote.
    const add = (artistName, tags, { requireGenre = false } = {}) => {
      const key = normalizeArtistName(artistName);
      if (!key) return;
      let map = byArtist.get(key);
      if (!map) {
        map = new Map();
        byArtist.set(key, map);
      }
      for (const raw of tags || []) {
        const name = typeof raw === 'string' ? raw : raw?.name;
        if (!name) continue;
        if (isNoiseTag(name)) continue;
        if (requireGenre && !isGenreTag(name)) continue;
        const tag = canonicalGenreName(name);
        if (!tag) continue;
        const weight = Number(raw?.count ?? raw?.weight);
        const existing = map.get(tag);
        if (!existing || weight > existing.weight) {
          // The canonical name keeps output stable across providers ("Hip-Hop/Rap"
          // from iTunes and "hip hop" from MusicBrainz must print the same word).
          map.set(tag, { name: tag, weight: weight > 0 ? weight : 1 });
        }
      }
    };

    const tagCacheKey = (name) => `name:${normalizeArtistName(name)}`;
    const missing = [];

    for (const artist of targets) {
      const cached = artistTags.get(tagCacheKey(artist.name));
      if (cached) add(artist.name, cached.tags || [], { requireGenre: true });
      else missing.push(artist);
    }

    if (missing.length) {
      const resolved = await musicbrainzTagsForArtists(missing);
      for (const artist of missing) {
        const key = normalizeArtistName(artist.name);
        if (resolved.has(key)) {
          artistTags.set(tagCacheKey(artist.name), { tags: resolved.get(key) });
        }
        add(artist.name, resolved.get(key) || [], { requireGenre: true });
      }
    }

    for (const artist of targets.slice(0, APPLE_GENRE_LIMIT)) {
      add(artist.name, await itunesGenresForArtist(artist.name));
    }

    if ([...byArtist.values()].every((map) => map.size === 0)) {
      for (const artist of targets) {
        add(artist.name, await deezerGenresForArtist(artist.name));
      }
    }

    // Hand the callers a ranked list rather than a map.
    const ranked = new Map();
    for (const [key, map] of byArtist) {
      ranked.set(
        key,
        [...map.values()].sort(
          (left, right) => right.weight - left.weight || left.name.localeCompare(right.name, 'en')
        )
      );
    }
    return ranked;
  }

  return {
    id: 'listenbrainz',
    requiresApiKey: false,

    async getUserInfo() {
      const { data } = await call(
        `/1/user/${encodeURIComponent(user)}/listen-count`,
        'ListenBrainz listen-count'
      );
      return {
        username: user,
        totalListens: Number(data?.payload?.count) || 0,
      };
    },

    async getListens({ from, to }) {
      return collectListens({
        from,
        to,
        fetchPage: async (maxTs) => {
          const { data } = await call(
            `/1/user/${encodeURIComponent(user)}/listens?count=${PAGE_SIZE}&max_ts=${maxTs}`,
            'ListenBrainz listens'
          );
          return data?.payload?.listens || [];
        },
      });
    },

    async getArtistArtwork({ name }) {
      return deezerArtistPictures(name);
    },

    async getAlbumArtwork({ artist, name, albumMbid }) {
      const urls = [];
      const coverArt = releaseArtworkUrl(albumMbid);
      if (coverArt) urls.push(coverArt);
      urls.push(...(await deezerAlbumCovers(artist, name)));
      return urls;
    },

    // ListenBrainz has no per-recording artwork; the release artwork carried by
    // the listens themselves already covers this step of the chain.
    async getTrackArtwork() {
      return [];
    },

    async getArtistTags(artists = []) {
      const targets = (artists || []).slice(0, TAG_SOURCE_LIMIT);
      const byArtist = await resolveArtistGenres(targets);
      return targets.map((artist) => ({
        name: artist.name,
        tags: [...(byArtist.get(normalizeArtistName(artist.name)) || [])],
      }));
    },

    async getTopTags(artists = []) {
      const targets = (artists || []).slice(0, TAG_SOURCE_LIMIT);
      const byArtist = await resolveArtistGenres(targets);
      const entries = targets.map((artist) => ({
        name: artist.name,
        tags: byArtist.get(normalizeArtistName(artist.name)) || [],
      }));
      const playcounts = new Map(targets.map((artist) => [artist.name, artist.playcount || 1]));
      return combineTagWeights(entries, playcounts, 50);
    },
  };
}
