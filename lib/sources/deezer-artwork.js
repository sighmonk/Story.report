import path from 'path';

import { getJson } from './http.js';
import { createDiskCache } from './cache.js';

const DEEZER_API_URL = 'https://api.deezer.com';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Cover art for a source that carries no images of its own (a Spotify export).
 *
 * Deezer's search is public and needs no key, and the answers are public
 * metadata only, so they are cached on disk for a month. Every lookup fails
 * soft: a source without artwork must still render.
 */
export function createDeezerArtwork({ cacheDir } = {}) {
  const root = cacheDir || path.join(process.cwd(), '.cache');
  const artists = createDiskCache(root, 'deezer-artists.json', { ttlMs: CACHE_TTL_MS });
  const albums = createDiskCache(root, 'deezer-albums.json', { ttlMs: CACHE_TTL_MS });

  return {
    async artistImage(name) {
      const key = String(name || '').trim().toLowerCase();
      if (!key) return [];
      const cached = artists.get(key);
      if (cached) return cached.urls || [];

      try {
        const { data } = await getJson(`${DEEZER_API_URL}/search/artist`, {
          params: { q: name, limit: 1 },
          label: 'Deezer artist search',
        });
        const artist = data?.data?.[0];
        const urls = [artist?.picture_xl, artist?.picture_big, artist?.picture_medium].filter(Boolean);
        if (urls.length) artists.set(key, { urls });
        return urls;
      } catch {
        return [];
      }
    },

    async albumCover(artist, name) {
      const key = `${String(artist || '').trim().toLowerCase()}|${String(name || '').trim().toLowerCase()}`;
      if (!artist || !name) return [];
      const cached = albums.get(key);
      if (cached) return cached.urls || [];

      try {
        const { data } = await getJson(`${DEEZER_API_URL}/search/album`, {
          params: { q: `${artist} ${name}`, limit: 1 },
          label: 'Deezer album search',
        });
        const album = data?.data?.[0];
        const urls = [album?.cover_xl, album?.cover_big, album?.cover_medium].filter(Boolean);
        if (urls.length) albums.set(key, { urls });
        return urls;
      } catch {
        return [];
      }
    },
  };
}
