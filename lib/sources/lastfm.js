import { getJson } from './http.js';
import { MissingCredentialsError, SourceError, UserNotFoundError } from './errors.js';
import { combineTagWeights } from './tag-weights.js';
import { createListen } from '../listens.js';

const API_BASE_URL = 'https://ws.audioscrobbler.com/2.0';

// Since 1 December 2026 a Last.fm API key only works while its owner holds a
// Last.fm Pro subscription. Only the scrobbling and auth methods are exempt, so
// every read method this adapter uses requires Pro.
export const PRO_REQUIRED_HINT =
  'A Last.fm API key now requires a Last.fm Pro subscription. ' +
  'ListenBrainz needs no API key at all — see https://listenbrainz.org/settings/import/ ' +
  'to bring your history across.';

function normalizeArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

// Last.fm returns images smallest first, so reversing gives the largest.
function imageUrls(imageField) {
  return normalizeArray(imageField)
    .map((entry) => entry?.['#text'] || '')
    .filter(Boolean)
    .reverse();
}

function lastfmErrorMessage(code, message) {
  if (code === 33) {
    return `${message || 'This API key requires Last.fm Pro'} (code 33). ${PRO_REQUIRED_HINT}`;
  }
  if (code === 10 || code === 26) {
    return `${message || 'Last.fm rejected the API key'} (code ${code}). ${PRO_REQUIRED_HINT}`;
  }
  if (code === 29) {
    return 'Last.fm rate limit exceeded. Try again in a few minutes.';
  }
  return `${message || 'Last.fm API error'} (code ${code})`;
}

export { lastfmErrorMessage };

export function normalizeRecentTrack(track) {
  const dateUts = track?.date?.uts;
  if (!dateUts) return null; // the "now playing" entry has no timestamp

  return createListen({
    listenedAt: Number(dateUts),
    artist: track?.artist?.['#text'] || track?.artist?.name || '',
    artistMbids: track?.artist?.mbid ? [track.artist.mbid] : [],
    album: track?.album?.['#text'] || track?.album?.name || null,
    track: track?.name || '',
    trackMbid: track?.mbid || null,
    durationMs: track?.duration ? Number(track.duration) : null,
    artworkUrl: imageUrls(track?.image)[0] || null,
  });
}

/**
 * Last.fm adapter (legacy).
 *
 * Reads require a Pro-backed API key; the CLI and the web UI both pass the
 * visitor's own credentials, never a shared instance key for anonymous users.
 */
export function createLastfmSource({ username, apiKey } = {}) {
  const user = (username || '').trim();
  const key = (apiKey || '').trim();

  function ensureCredentials() {
    if (!user || !key) {
      throw new MissingCredentialsError(
        'Last.fm requires a username and an API key. ' + PRO_REQUIRED_HINT
      );
    }
  }

  async function call(params, label, { signal } = {}) {
    ensureCredentials();

    let data;
    try {
      ({ data } = await getJson(API_BASE_URL, {
        params: { ...params, api_key: key, format: 'json' },
        label,
        signal,
      }));
    } catch (error) {
      // Since the Pro requirement Last.fm answers blocked reads with a 4xx
      // status and the usual JSON error body (for example HTTP 403, error 33).
      const body = error.body;
      if (!body || typeof body !== 'object' || !body.error) throw error;
      data = body;
    }

    if (data && data.error) {
      const code = Number(data.error);
      if (code === 6) {
        throw new UserNotFoundError(`Last.fm user "${user}" was not found.`);
      }
      throw new SourceError(lastfmErrorMessage(code, data.message), `lastfm_${code}`);
    }

    return data;
  }

  async function fetchArtistTags(artists = []) {
    const responses = await Promise.all(
      artists.slice(0, 50).map(async (artist) => {
        const data = await call(
          { method: 'artist.getTopTags', artist: artist.name },
          'Last.fm artist.getTopTags'
        );
        return { artist, data };
      })
    );

    return responses.map(({ artist, data }) => ({
      name: artist.name,
      // Last.fm also publishes a 0–100 vote count per tag; keep it so a strong
      // tag outweighs a weak one from the same artist.
      tags: normalizeArray(data?.toptags?.tag)
        .slice(0, 50)
        .map((tag) => ({ name: String(tag?.name || '').trim(), weight: Number(tag?.count) || 1 }))
        .filter((tag) => tag.name),
    }));
  }

  return {
    id: 'lastfm',
    requiresApiKey: true,

    async getUserInfo() {
      const data = await call({ method: 'user.getInfo', user }, 'Last.fm user.getInfo');
      const info = data.user || {};
      return {
        username: info.name || user,
        totalListens: parseInt(info.playcount, 10) || 0,
        realname: info.realname || info.name || user,
        country: info.country || '',
      };
    },

    async getListens({ from, to, signal }) {
      const listens = [];
      let page = 1;
      let totalPages = 1;

      while (page <= totalPages) {
        const data = await call(
          { method: 'user.getRecentTracks', user, from, to, limit: 200, page },
          'Last.fm user.getRecentTracks',
          { signal }
        );

        const recent = data.recenttracks;
        for (const track of normalizeArray(recent?.track)) {
          const listen = normalizeRecentTrack(track);
          if (listen) listens.push(listen);
        }

        totalPages = parseInt(recent?.['@attr']?.totalPages, 10) || 1;
        page += 1;
      }

      return listens;
    },

    async getArtistArtwork({ name }) {
      if (!name) return [];
      const data = await call(
        { method: 'artist.getInfo', artist: name, user },
        'Last.fm artist.getInfo'
      );
      return imageUrls(data.artist?.image);
    },

    async getAlbumArtwork({ artist, name }) {
      if (!artist || !name) return [];
      const data = await call(
        { method: 'album.getInfo', artist, album: name, user },
        'Last.fm album.getInfo'
      );
      return imageUrls(data.album?.image);
    },

    async getTrackArtwork({ artist, name }) {
      if (!artist || !name) return [];
      const data = await call(
        { method: 'track.getInfo', artist, track: name, user },
        'Last.fm track.getInfo'
      );
      return [
        ...imageUrls(data.track?.album?.image),
        ...imageUrls(data.track?.image),
      ];
    },

    async getArtistTags(artists = []) {
      try {
        return await fetchArtistTags(artists);
      } catch (error) {
        console.warn(`⚠️  Could not derive artist tags: ${error.message}`);
        return [];
      }
    },

    async getTopTags(artists = []) {
      try {
        const entries = await fetchArtistTags(artists);
        const playcounts = new Map((artists || []).map((artist) => [artist.name, artist.playcount || 1]));
        return combineTagWeights(entries, playcounts, 50);
      } catch (error) {
        console.warn(`⚠️  Could not derive tags: ${error.message}`);
        return [];
      }
    },

    // Last.fm has no MusicBrainz genre vocabulary: its whole tag ranking is the
    // genre pool, so the "also include tags" switch has nothing extra to add.
    async getTagPool(artists = []) {
      try {
        const entries = await fetchArtistTags(artists);
        const playcounts = new Map((artists || []).map((artist) => [artist.name, artist.playcount || 1]));
        return { genres: combineTagWeights(entries, playcounts, 50), tags: [] };
      } catch (error) {
        console.warn(`⚠️  Could not derive tags: ${error.message}`);
        return { genres: [], tags: [] };
      }
    },
  };
}
