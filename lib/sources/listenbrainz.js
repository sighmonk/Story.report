import path from 'path';
import { getJson } from './http.js';
import { MissingCredentialsError, SourceError, UserNotFoundError } from './errors.js';
import { createDiskCache } from './cache.js';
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
// After a rate limit or outage, stop calling MusicBrainz for a while instead of
// retrying it once per artist.
const MUSICBRAINZ_COOLDOWN_MS = 5 * 60 * 1000;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// Tags only need the artists that can appear in the mosaic, and every
// MusicBrainz request costs a second.
const TAG_SOURCE_LIMIT = 10;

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

/**
 * MusicBrainz returns curated genres and user tags as objects; search results
 * only carry `tags`. Both are flattened into a short list of unique genre names.
 */
export function tagNamesFromMusicbrainz(data, limit = 10) {
  const toName = (tag) => (typeof tag === 'string' ? tag : tag?.name);
  const genres = (data?.genres || []).map(toName).filter(Boolean);
  const tags = (data?.tags || [])
    .map(toName)
    .filter(Boolean)
    .filter((name) => !isNoiseTag(name));
  return [...new Set([...genres, ...tags])].slice(0, limit);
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

/**
 * Picks the best MusicBrainz search hit: an exact name match first, then the
 * highest-scoring result. Low-confidence hits are ignored so the word cloud does
 * not get tags from the wrong artist.
 */
export function pickMusicbrainzArtist(artists, query) {
  const candidates = (artists || []).filter((artist) => artist?.id && (artist.score ?? 0) >= 90);
  if (!candidates.length) return null;

  const normalized = String(query || '').trim().toLowerCase();
  const exact = candidates.find(
    (artist) => String(artist.name || '').trim().toLowerCase() === normalized
  );
  return exact || candidates[0];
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
  const artistTags = createDiskCache(cacheRoot, 'musicbrainz-artists.json', { ttlMs: CACHE_TTL_MS });
  const deezerGenres = createDiskCache(cacheRoot, 'deezer-genres.json', { ttlMs: CACHE_TTL_MS });
  const itunesArtists = createDiskCache(cacheRoot, 'itunes-artists.json', { ttlMs: CACHE_TTL_MS });

  // MusicBrainz allows one request per second; a busy or rate-limited server puts
  // the whole endpoint on cooldown instead of being retried for every artist.
  let lastMusicbrainzRequestAt = 0;
  let musicbrainzBlockedUntil = 0;

  async function musicbrainzGet(url, params, label) {
    const waitMs = lastMusicbrainzRequestAt + musicbrainzMinIntervalMs - Date.now();
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastMusicbrainzRequestAt = Date.now();
    const { data } = await http(url, { params, label });
    return data;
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

  async function fetchMusicbrainzTags({ mbid, name }) {
    if (Date.now() < musicbrainzBlockedUntil) return null;

    try {
      if (mbid) {
        const data = await musicbrainzGet(
          `${MUSICBRAINZ_API_URL}/artist/${mbid}`,
          { inc: 'genres+tags', fmt: 'json' },
          'MusicBrainz artist'
        );
        return { mbid, tags: tagNamesFromMusicbrainz(data) };
      }

      for (const query of musicbrainzSearchQueries(name)) {
        const data = await musicbrainzGet(
          `${MUSICBRAINZ_API_URL}/artist`,
          { query: `artist:"${query}"`, fmt: 'json', limit: 5 },
          'MusicBrainz artist search'
        );
        const hit = pickMusicbrainzArtist(data?.artists, query);
        if (hit) return { mbid: hit.id, tags: tagNamesFromMusicbrainz(hit) };
      }
      return null;
    } catch (error) {
      if (error?.status === 429 || error?.status >= 500) {
        musicbrainzBlockedUntil = Date.now() + MUSICBRAINZ_COOLDOWN_MS;
      }
      return null;
    }
  }

  // Resolved MBIDs and their tags are cached by MBID, and by name for artists
  // whose listens carried no MBID.
  async function tagsForArtist(artist) {
    const mbid = artist.artistMbids?.[0];
    const key = mbid
      ? `mbid:${mbid}`
      : `name:${String(artist.name || '').trim().toLowerCase()}`;

    const cached = artistTags.get(key);
    if (cached) return cached.tags || [];

    const result = await fetchMusicbrainzTags({ mbid, name: artist.name });
    if (!result) return [];

    artistTags.set(key, { tags: result.tags, mbid: result.mbid || mbid || null });
    if (result.mbid && !mbid) {
      artistTags.set(`mbid:${result.mbid}`, { tags: result.tags, mbid: result.mbid });
    }
    return result.tags;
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
      if (!genre) return [];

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

    async getTopTags(artists = []) {
      const targets = (artists || []).slice(0, TAG_SOURCE_LIMIT);
      const genreWeights = new Map();

      const addGenres = (names, weight) => {
        for (const name of names) {
          if (isNoiseTag(name)) continue;
          const key = canonicalGenreName(name);
          if (!key) continue;
          genreWeights.set(key, (genreWeights.get(key) || 0) + weight);
        }
      };

      for (const artist of targets) {
        const weight = artist.playcount || 1;
        // Curated/genre-filtered MusicBrainz words first, then Apple's broad
        // genre, which fills in the artists MusicBrainz knows nothing about.
        addGenres(await tagsForArtist(artist), weight);
        addGenres(await itunesGenresForArtist(artist.name), weight);
      }

      if (genreWeights.size === 0) {
        for (const artist of targets) {
          addGenres(await deezerGenresForArtist(artist.name), artist.playcount || 1);
        }
      }

      return [...genreWeights.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 50)
        .map(([name, count]) => ({ name, count }));
    },
  };
}
