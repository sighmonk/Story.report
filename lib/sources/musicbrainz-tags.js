import path from 'path';

import { getJson } from './http.js';
import { createDiskCache } from './cache.js';
import { musicbrainzSearchQueries, normalizeArtistName } from './listenbrainz.js';

const MUSICBRAINZ_API_URL = 'https://musicbrainz.org/ws/2';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// MusicBrainz asks for one request per second and answers several artist
// queries in one search, so a batch of four keeps a cold pool short.
const BATCH_SIZE = 4;
const MIN_SCORE = 90;

function rankedTags(tags) {
  return (tags || [])
    .map((tag) => ({ name: String(tag?.name || '').trim(), count: Number(tag?.count) || 1 }))
    .filter((tag) => tag.name)
    .slice(0, 50);
}

/**
 * Artist tags for a source that carries none of its own (a Spotify export).
 *
 * The official genre vocabulary lives in MusicBrainz, but Spotify only gives
 * names, so this looks artists up by name with a confidence floor, batches the
 * queries, spaces the requests and caches the answers for a month — the same
 * cache file and key shape the ListenBrainz adapter writes. Everything fails
 * soft: no tags only means no tag cloud.
 */
export function createMusicbrainzTags({ cacheDir, minIntervalMs = 1100 } = {}) {
  const root = cacheDir || path.join(process.cwd(), '.cache');
  const cache = createDiskCache(root, 'musicbrainz-artist-tags.json', { ttlMs: CACHE_TTL_MS });
  let lastRequestAt = 0;
  let blocked = false;

  async function throttle() {
    const wait = lastRequestAt + minIntervalMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
  }

  async function search(queries) {
    if (!queries.length || blocked) return new Map();

    const query = queries
      .map((name) => `artist:"${String(name).replace(/"/g, '')}"`)
      .join(' OR ');

    await throttle();
    let data;
    try {
      ({ data } = await getJson(`${MUSICBRAINZ_API_URL}/artist`, {
        params: { query, fmt: 'json', limit: 100 },
        label: 'MusicBrainz artist search',
      }));
    } catch {
      // A busy MusicBrainz is common; stop for this render instead of stalling it.
      blocked = true;
      return new Map();
    }

    const hits = new Map();
    for (const hit of data?.artists || []) {
      if ((hit?.score ?? 0) < MIN_SCORE) continue;
      const key = normalizeArtistName(hit.name);
      if (!hits.has(key)) hits.set(key, hit);
    }
    return hits;
  }

  return {
    /**
     * Resolves tags for `[{ name }]` and returns a map keyed by the normalised
     * artist name. Unresolved artists are absent, never guessed.
     */
    async tagsForArtists(artists = []) {
      const found = new Map();
      const missing = [];

      for (const artist of artists) {
        const key = normalizeArtistName(artist?.name);
        if (!key || found.has(key) || missing.some((item) => item.key === key)) continue;
        const cached = cache.get(`tags-v2:${key}`);
        if (cached) {
          found.set(key, cached.tags || []);
        } else {
          missing.push({ key, name: artist.name, query: musicbrainzSearchQueries(artist.name)[0] });
        }
      }

      let pending = missing;
      for (let pass = 0; pass < 2 && pending.length && !blocked; pass += 1) {
        const unresolved = [];

        for (let index = 0; index < pending.length; index += BATCH_SIZE) {
          if (blocked) break;
          const batch = pending.slice(index, index + BATCH_SIZE);
          const hits = await search(batch.map((item) => item.query));

          for (const item of batch) {
            const hit = hits.get(normalizeArtistName(item.query));
            if (!hit) {
              unresolved.push(item);
              continue;
            }
            const tags = rankedTags(hit.tags);
            found.set(item.key, tags);
            cache.set(`tags-v2:${item.key}`, { tags });
          }
        }

        // Only a "feat." credit is worth a second pass, with the lead artist.
        pending = unresolved
          .map((item) => ({ ...item, query: musicbrainzSearchQueries(item.name)[1] }))
          .filter((item) => item.query);
      }

      return found;
    },
  };
}
