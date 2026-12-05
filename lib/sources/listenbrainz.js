import path from 'path';
import { getJson, postJson as postJsonRequest } from './http.js';
import { MissingCredentialsError, SourceError, UserNotFoundError } from './errors.js';
import { createDiskCache } from './cache.js';
import { combineTagWeights } from './tag-weights.js';
import { canonicalGenreName, rankedTagsFromTags, isGenreTag, isNoiseTag } from './genres.js';
import { createListen } from '../listens.js';

// Keep the historical import path working: several modules and tests import
// these helpers from the ListenBrainz adapter.
export { canonicalGenreName, genreNamesFromTags, genreTagsFromTags, isGenreTag, isNoiseTag } from './genres.js';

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
// Release and recording tags are a second ranking next to the artist genres.
// Every lookup is one MusicBrainz request, so only the very top of each list is
// asked for and the answer is cached for a month.
const TAG_ENTITY_LIMIT = 5;

// Discovery lookups are optional and must never hold up a render: every call
// gets one short attempt and the answer is cached like the other public data.
const LABS_API_URL = 'https://labs.api.listenbrainz.org';
const DISCOVERY_TIMEOUT_MS = 6000;
const DISCOVERY_SEED_LIMIT = 5;
const SIMILAR_ARTIST_ALGORITHM =
  'session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30';
const LIVE_OR_REMIX = /\((?:live|remix|remixes|compilation|deluxe|edition|anniversary)\b/i;

export function normalizeArtistName(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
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
  postJson = postJsonRequest,
  musicbrainzMinIntervalMs = MUSICBRAINZ_MIN_INTERVAL_MS,
} = {}) {
  const user = (username || '').trim();
  const cacheRoot = cacheDir || path.join(process.cwd(), '.cache');

  // Public metadata only: artwork, MusicBrainz tags and Deezer genre fallbacks.
  const artistImages = createDiskCache(cacheRoot, 'deezer-artists.json', { ttlMs: CACHE_TTL_MS });
  const artistTags = createDiskCache(cacheRoot, 'musicbrainz-artist-tags.json', { ttlMs: CACHE_TTL_MS });
  const albumTags = createDiskCache(cacheRoot, 'musicbrainz-album-tags.json', { ttlMs: CACHE_TTL_MS });
  const trackTags = createDiskCache(cacheRoot, 'musicbrainz-track-tags.json', { ttlMs: CACHE_TTL_MS });
  const deezerGenres = createDiskCache(cacheRoot, 'deezer-genres.json', { ttlMs: CACHE_TTL_MS });
  const itunesArtists = createDiskCache(cacheRoot, 'itunes-artists.json', { ttlMs: CACHE_TTL_MS });
  // Discovery metadata: similar artists, Deezer releases, CF recommendations,
  // radio expansion and recording titles. Public data only, cached for a month.
  const similarArtists = createDiskCache(cacheRoot, 'listenbrainz-similar-artists.json', { ttlMs: CACHE_TTL_MS });
  const artistReleases = createDiskCache(cacheRoot, 'deezer-artist-albums.json', { ttlMs: CACHE_TTL_MS });
  const cfRecommendations = createDiskCache(cacheRoot, 'listenbrainz-recommendations.json', { ttlMs: CACHE_TTL_MS });
  const radioRecordings = createDiskCache(cacheRoot, 'listenbrainz-radio.json', { ttlMs: CACHE_TTL_MS });
  const recordingMetadata = createDiskCache(cacheRoot, 'listenbrainz-recording-metadata.json', { ttlMs: CACHE_TTL_MS });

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

  async function call(pathname, label, { signal } = {}) {
    ensureUsername();
    try {
      return await http(`${API_BASE_URL}${pathname}`, { label, signal });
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
   */  async function musicbrainzTagsForArtists(artists) {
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
          found.set(normalizeArtistName(item.name), rankedTagsFromTags(hit.tags, 50));
        }
      }

      // Only "feat." credits are worth retrying, and only with the lead artist.
      pending = unresolved
        .map((item) => ({ name: item.name, query: musicbrainzSearchQueries(item.name)[1] }))
        .filter((item) => item.query);
    }

    return found;
  }

  // Release and recording tags are a second, optional ranking next to the
  // artist genres. One lookup per entity, cached for the same month as the
  // artist tags; an entity without an MBID is skipped rather than searched for,
  // and a failed lookup only drops that entity.
  async function entityTags(kind, mbid, cache) {
    const id = String(mbid || '').trim().toLowerCase();
    if (!id) return [];

    const cached = cache.get(id);
    if (cached) return cached.tags || [];

    const data = await musicbrainzGet(
      `${MUSICBRAINZ_API_URL}/${kind}/${encodeURIComponent(id)}`,
      { inc: 'tags', fmt: 'json' },
      `MusicBrainz ${kind} tags`
    );
    const tags = rankedTagsFromTags(data?.tags, 50);
    if (tags.length) cache.set(id, { tags });
    return tags;
  }

  async function tagsForEntities(kind, entities, cache) {
    const resolved = [];
    for (const entity of (entities || []).slice(0, TAG_ENTITY_LIMIT)) {
      const tags = await entityTags(kind, entity?.mbid, cache);
      if (!tags.length) continue;
      resolved.push({
        name: String(entity?.name || ''),
        playcount: Number(entity?.playcount) || 1,
        tags,
      });
    }
    return resolved;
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
   * Classified tags per artist: MusicBrainz first (cached), Apple's broad genre
   * for the artists MusicBrainz has nothing for, then Deezer only when the whole
   * pool is still empty. Every entry is `{ name, weight, kind }`, where `kind`
   * is `genre` for the official vocabulary and `tag` for the rest. Shared by
   * `getTopTags`, `getTagPool` and `getArtistTags`.
   */
  async function resolveArtistTags(targets) {
    const byArtist = new Map();

    // The MusicBrainz vote count is kept, and the Apple/Deezer fallbacks count
    // as one vote. Apple and Deezer only ever contribute genres.
    const add = (artistName, tags, kindOverride = null) => {
      const key = normalizeArtistName(artistName);
      if (!key) return;
      let map = byArtist.get(key);
      if (!map) {
        map = new Map();
        byArtist.set(key, map);
      }
      for (const raw of tags || []) {
        const name = typeof raw === 'string' ? raw : raw?.name;
        if (!name || isNoiseTag(name)) continue;
        const tag = canonicalGenreName(name);
        if (!tag) continue;
        const kind = kindOverride || (isGenreTag(name) ? 'genre' : 'tag');
        const weight = Number(raw?.count ?? raw?.weight);
        const existing = map.get(tag);
        if (!existing || weight > existing.weight) {
          // The canonical name keeps output stable across providers ("Hip-Hop/Rap"
          // from iTunes and "hip hop" from MusicBrainz must print the same word).
          map.set(tag, { name: tag, weight: weight > 0 ? weight : 1, kind });
        }
      }
    };

    // `tags-v2` also keeps a cache written by the genre-only resolver from
    // being read here: that cache lacks the non-genre tags the pool needs.
    const tagCacheKey = (name) => `tags-v2:${normalizeArtistName(name)}`;
    const missing = [];

    for (const artist of targets) {
      const cached = artistTags.get(tagCacheKey(artist.name));
      if (cached) add(artist.name, cached.tags || []);
      else missing.push(artist);
    }

    if (missing.length) {
      const resolved = await musicbrainzTagsForArtists(missing);
      for (const artist of missing) {
        const key = normalizeArtistName(artist.name);
        if (resolved.has(key)) {
          artistTags.set(tagCacheKey(artist.name), { tags: resolved.get(key) });
        }
        add(artist.name, resolved.get(key) || []);
      }
    }

    for (const artist of targets.slice(0, APPLE_GENRE_LIMIT)) {
      add(artist.name, await itunesGenresForArtist(artist.name), 'genre');
    }

    if ([...byArtist.values()].every((map) => map.size === 0)) {
      for (const artist of targets) {
        add(artist.name, await deezerGenresForArtist(artist.name), 'genre');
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

  /** `combineTagWeights` input for every tag of every artist, with its kind. */
  function entriesFor(targets, byArtist) {
    return targets.map((artist) => ({
      name: artist.name,
      tags: (byArtist.get(normalizeArtistName(artist.name)) || []).map(({ name, weight, kind }) => ({
        name,
        weight,
        kind,
      })),
    }));
  }

  function splitKinds(ranked) {
    return {
      genres: ranked
        .filter((tag) => tag.kind === 'genre')
        .map(({ name, count }) => ({ name, count })),
      tags: ranked
        .filter((tag) => tag.kind === 'tag')
        .map(({ name, count }) => ({ name, count })),
    };
  }

  function playcountsFor(targets) {
    return new Map(targets.map((artist) => [artist.name, artist.playcount || 1]));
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

    async getListens({ from, to, signal }) {
      return collectListens({
        from,
        to,
        fetchPage: async (maxTs) => {
          const { data } = await call(
            `/1/user/${encodeURIComponent(user)}/listens?count=${PAGE_SIZE}&max_ts=${maxTs}`,
            'ListenBrainz listens',
            { signal }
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
      const byArtist = await resolveArtistTags(targets);
      return targets.map((artist) => ({
        name: artist.name,
        tags: (byArtist.get(normalizeArtistName(artist.name)) || [])
          .filter((tag) => tag.kind === 'genre')
          .map(({ name, weight }) => ({ name, weight })),
      }));
    },

    async getTopTags(artists = []) {
      const targets = (artists || []).slice(0, TAG_SOURCE_LIMIT);
      const byArtist = await resolveArtistTags(targets);
      const ranked = combineTagWeights(entriesFor(targets, byArtist), playcountsFor(targets), 500);
      return splitKinds(ranked).genres.slice(0, 50);
    },

    // The monthly story can widen the cloud to non-genre tags; /stats, the
    // wrapped deck and the genre bars keep using `getTopTags` (genres only).
    async getTagPool(artists = []) {
      const targets = (artists || []).slice(0, TAG_SOURCE_LIMIT);
      const byArtist = await resolveArtistTags(targets);
      const ranked = combineTagWeights(entriesFor(targets, byArtist), playcountsFor(targets), 500);
      const { genres, tags } = splitKinds(ranked);
      return { genres: genres.slice(0, 50), tags: tags.slice(0, 50) };
    },

    // Optional per-entity tags for /stats: `[{ name, playcount, mbid }]` in,
    // `[{ name, playcount, tags: [{ name, weight }] }]` out. Both are bounded
    // and cached, and an adapter without them simply renders no ranking.
    async getAlbumTags(albums = []) {
      return tagsForEntities('release', albums, albumTags);
    },

    async getTrackTags(tracks = []) {
      return tagsForEntities('recording', tracks, trackTags);
    },

    // Discovery suggestions. Every method is best effort: a provider failure or
    // an empty answer returns `[]` and only that suggestion slot is dropped.
    // No token is involved and every answer is cached with the public metadata.
    async getSimilarArtists({ seeds = [] } = {}) {
      const seedMbids = [
        ...new Set(
          (seeds || [])
            .map((seed) => String(seed?.artistMbid || seed?.artistMbids?.[0] || '').toLowerCase())
            .filter(Boolean)
        ),
      ].slice(0, DISCOVERY_SEED_LIMIT);
      if (!seedMbids.length) return [];

      const cacheKey = [...seedMbids].sort().join(',');
      const cached = similarArtists.get(cacheKey);
      if (cached) return cached.results || [];

      const seedNameByMbid = new Map(
        (seeds || [])
          .map((seed) => [
            String(seed?.artistMbid || seed?.artistMbids?.[0] || '').toLowerCase(),
            seed?.name || '',
          ])
          .filter(([mbid]) => mbid)
      );

      try {
        const { data } = await postJson(`${LABS_API_URL}/similar-artists/json`, {
          data: [{ artist_mbids: seedMbids, algorithm: SIMILAR_ARTIST_ALGORITHM }],
          label: 'ListenBrainz similar artists',
          timeoutMs: DISCOVERY_TIMEOUT_MS,
          maxAttempts: 1,
        });
        const results = (Array.isArray(data) ? data : [])
          .map((row) => ({
            seed: seedNameByMbid.get(String(row?.reference_mbid || '').toLowerCase()) || null,
            name: String(row?.name || '').trim(),
            artistMbid: String(row?.artist_mbid || '').toLowerCase(),
            score: Number(row?.score) || 0,
          }))
          .filter((row) => row.name && row.artistMbid);
        similarArtists.set(cacheKey, { results });
        return results;
      } catch {
        return [];
      }
    },

    // Releases by an artist that never appear in the range, through Deezer.
    async getArtistAlbums({ name } = {}) {
      const artistName = String(name || '').trim();
      if (!artistName) return [];

      const cacheKey = normalizeArtistName(artistName);
      const cached = artistReleases.get(cacheKey);
      if (cached) return cached.albums || [];

      try {
        const search = await http(`${DEEZER_API_URL}/search/artist`, {
          params: { q: artistName, limit: 1 },
          label: 'Deezer artist search',
          timeoutMs: DISCOVERY_TIMEOUT_MS,
          maxAttempts: 1,
        });
        const artist = search?.data?.data?.[0];
        if (!artist?.id) return [];

        const response = await http(`${DEEZER_API_URL}/artist/${encodeURIComponent(artist.id)}/albums`, {
          params: { limit: 50 },
          label: 'Deezer artist albums',
          timeoutMs: DISCOVERY_TIMEOUT_MS,
          maxAttempts: 1,
        });
        const seen = new Set();
        const albums = (response?.data?.data || [])
          .filter((album) => !album?.record_type || album.record_type === 'album')
          .filter((album) => !LIVE_OR_REMIX.test(String(album?.title || '')))
          .map((album) => ({
            name: String(album?.title || '').trim(),
            artist: String(artist.name || artistName).trim(),
            year: album?.release_date ? Number(String(album.release_date).slice(0, 4)) || null : null,
            deezerId: album?.id ? String(album.id) : null,
            imageUrl: album?.cover_xl || album?.cover_big || album?.cover_medium || null,
          }))
          .filter((album) => {
            const key = album.name.toLowerCase();
            if (!album.name || seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        artistReleases.set(cacheKey, { albums });
        return albums;
      } catch {
        return [];
      }
    },

    // The user's collaborative-filtering recommendations; 204 means the model
    // has nothing for this account and is not an error.
    async getRecommendedTracks({ count = 5 } = {}) {
      try {
        ensureUsername();
      } catch {
        return [];
      }
      const cacheKey = `${user}:${Number(count) || 5}`;
      const cached = cfRecommendations.get(cacheKey);
      if (cached) return cached.recordings || [];

      try {
        const { status, data } = await http(
          `${API_BASE_URL}/1/cf/recommendation/user/${encodeURIComponent(user)}/recording`,
          {
            params: { count: Number(count) || 5 },
            label: 'ListenBrainz recommendations',
            timeoutMs: DISCOVERY_TIMEOUT_MS,
            maxAttempts: 1,
          }
        );
        if (status === 204 || !data) {
          cfRecommendations.set(cacheKey, { recordings: [] });
          return [];
        }
        const recordings = (data?.payload?.mbids || [])
          .map((entry) => ({
            recordingMbid: String(entry?.recording_mbid || '').toLowerCase(),
            score: Number(entry?.score) || 0,
            latestListenedAt: entry?.latest_listened_at || null,
          }))
          .filter((entry) => entry.recordingMbid);
        cfRecommendations.set(cacheKey, { recordings });
        return recordings;
      } catch {
        return [];
      }
    },

    // Fallback for the track slot: the recordings ListenBrainz radio would play
    // after a seed artist, grouped by similar artist.
    async getRadioRecordings({ seedMbid } = {}) {
      const seed = String(seedMbid || '').toLowerCase();
      if (!seed) return [];

      const cached = radioRecordings.get(seed);
      if (cached) return cached.recordings || [];

      try {
        const { data } = await http(
          `${API_BASE_URL}/1/lb-radio/artist/${encodeURIComponent(seed)}`,
          {
            params: {
              mode: 'easy',
              max_similar_artists: 3,
              max_recordings_per_artist: 3,
              pop_begin: 0,
              pop_end: 100,
            },
            label: 'ListenBrainz radio',
            timeoutMs: DISCOVERY_TIMEOUT_MS,
            maxAttempts: 1,
          }
        );
        const recordings = Object.values(data && typeof data === 'object' ? data : {})
          .flat()
          .map((entry) => ({
            recordingMbid: String(entry?.recording_mbid || '').toLowerCase(),
            artistMbid: String(entry?.similar_artist_mbid || '').toLowerCase(),
            artist: String(entry?.similar_artist_name || '').trim(),
            totalListenCount: Number(entry?.total_listen_count) || 0,
          }))
          .filter((entry) => entry.recordingMbid)
          .sort((left, right) => right.totalListenCount - left.totalListenCount);
        radioRecordings.set(seed, { recordings });
        return recordings;
      } catch {
        return [];
      }
    },

    // One batched ListenBrainz metadata call resolves titles for up to five
    // recording MBIDs; every answer is cached per recording.
    async getRecordingMetadata({ mbids = [] } = {}) {
      const wanted = [
        ...new Set((mbids || []).map((mbid) => String(mbid || '').toLowerCase()).filter(Boolean)),
      ].slice(0, DISCOVERY_SEED_LIMIT + 2);
      if (!wanted.length) return [];

      const known = new Map();
      const missing = [];
      for (const mbid of wanted) {
        const cached = recordingMetadata.get(mbid);
        if (cached) known.set(mbid, cached.recording);
        else missing.push(mbid);
      }

      if (missing.length) {
        try {
          const { data } = await http(`${API_BASE_URL}/1/metadata/recording/`, {
            params: { recording_mbids: missing.join(','), inc: 'artist release' },
            label: 'ListenBrainz recording metadata',
            timeoutMs: DISCOVERY_TIMEOUT_MS,
            maxAttempts: 1,
          });
          for (const mbid of missing) {
            const payload = data?.[mbid];
            if (!payload) continue;
            const recording = {
              recordingMbid: mbid,
              name: String(payload.recording?.name || '').trim(),
              artist: String(payload.artist?.name || payload.artist?.artists?.[0]?.name || '').trim(),
              release: String(payload.release?.name || '').trim() || null,
              releaseMbid: payload.release?.mbid || null,
              imageUrl: releaseArtworkUrl(payload.release?.caa_release_mbid || payload.release?.mbid),
            };
            if (!recording.name) continue;
            recordingMetadata.set(mbid, { recording });
            known.set(mbid, recording);
          }
        } catch {
          // A failed lookup only drops the track slot.
        }
      }

      return wanted.map((mbid) => known.get(mbid)).filter(Boolean);
    },
  };
}
