import path from 'path';
import { getJson } from './http.js';
import { MissingCredentialsError, SourceError, UserNotFoundError } from './errors.js';
import { createDiskCache } from './cache.js';
import { createListen } from '../listens.js';

const API_BASE_URL = 'https://api.listenbrainz.org';
const MUSICBRAINZ_API_URL = 'https://musicbrainz.org/ws/2';
const DEEZER_API_URL = 'https://api.deezer.com';
const COVER_ART_URL = 'https://coverartarchive.org';

// `listens` returns at most 1000 entries per request and `max_ts` / `min_ts`
// cannot be combined, so a month is paged backwards on `max_ts` alone.
const PAGE_SIZE = 1000;
const MAX_PAGES = 100;
// MusicBrainz allows one request per second per client.
const MUSICBRAINZ_MIN_INTERVAL_MS = 1100;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TAG_SOURCE_LIMIT = 20;

let lastMusicbrainzRequestAt = 0;

async function throttleMusicbrainz() {
  const waitMs = lastMusicbrainzRequestAt + MUSICBRAINZ_MIN_INTERVAL_MS - Date.now();
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastMusicbrainzRequestAt = Date.now();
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

export function createListenbrainzSource({ username, cacheDir } = {}) {
  const user = (username || '').trim();
  const cacheRoot = cacheDir || path.join(process.cwd(), '.cache');

  // Public metadata only: artist pictures and MusicBrainz tags.
  const artistImages = createDiskCache(cacheRoot, 'deezer-artists.json', { ttlMs: CACHE_TTL_MS });
  const artistTags = createDiskCache(cacheRoot, 'musicbrainz-artists.json', { ttlMs: CACHE_TTL_MS });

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
      return await getJson(`${API_BASE_URL}${pathname}`, { label });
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
      const { data } = await getJson(`${DEEZER_API_URL}/search/artist`, {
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
      const { data } = await getJson(`${DEEZER_API_URL}/search/album`, {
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

  async function musicbrainzTags(artistMbid) {
    const cached = artistTags.get(artistMbid);
    if (cached) return cached.tags || [];

    await throttleMusicbrainz();
    try {
      const { data } = await getJson(`${MUSICBRAINZ_API_URL}/artist/${artistMbid}`, {
        params: { inc: 'genres+tags', fmt: 'json' },
        label: 'MusicBrainz artist',
      });
      const names = [...(data?.genres || []), ...(data?.tags || [])]
        .map((tag) => tag?.name)
        .filter(Boolean);
      const tags = [...new Set(names)].slice(0, 10);
      artistTags.set(artistMbid, { tags });
      return tags;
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
      const tagCounts = new Map();

      for (const artist of artists.slice(0, TAG_SOURCE_LIMIT)) {
        const artistMbid = artist.artistMbids?.[0];
        if (!artistMbid) continue;

        for (const tag of await musicbrainzTags(artistMbid)) {
          tagCounts.set(tag, (tagCounts.get(tag) || 0) + (artist.playcount || 0));
        }
      }

      return [...tagCounts.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 50)
        .map(([name, count]) => ({ name, count }));
    },
  };
}
