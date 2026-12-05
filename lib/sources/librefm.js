import { createAudioscrobblerSource } from './audioscrobbler.js';
import { createDeezerArtwork } from './deezer-artwork.js';

const API_BASE_URL = 'https://libre.fm/2.0';

/**
 * Libre.fm adapter.
 *
 * Libre.fm is the free, federated scrobbler that mirrors the AudioScrobbler 2.0
 * API, so it needs no API key and no Pro subscription — only the username.
 * It has no artwork at all, so a missing image falls back to Deezer's public
 * search instead of the colour placeholder the template would otherwise draw.
 * Its catalogue and user base are far smaller than Last.fm's, which is why it
 * is an alternative, not a replacement.
 */
export function createLibrefmSource({ username, apiKey, cacheDir } = {}) {
  const source = createAudioscrobblerSource({
    id: 'librefm',
    baseUrl: API_BASE_URL,
    label: 'Libre.fm',
    username,
    apiKey,
    requiresApiKey: false,
    missingCredentialsMessage: 'Libre.fm requires a username.',
  });

  const artwork = createDeezerArtwork({ cacheDir });

  async function fallback(provider, lookup) {
    try {
      const urls = await provider();
      if (urls.length) return urls;
    } catch {
      // fall through to Deezer
    }
    return lookup();
  }

  return {
    ...source,
    async getArtistArtwork({ name } = {}) {
      return fallback(() => source.getArtistArtwork({ name }), () => artwork.artistImage(name));
    },
    async getAlbumArtwork({ artist, name } = {}) {
      return fallback(
        () => source.getAlbumArtwork({ artist, name }),
        () => artwork.albumCover(artist, name)
      );
    },
    async getTrackArtwork({ artist, name } = {}) {
      return fallback(
        () => source.getTrackArtwork({ artist, name }),
        () => artwork.albumCover(artist, name)
      );
    },
  };
}
