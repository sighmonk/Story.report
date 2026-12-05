import { getJson } from './http.js';
import { MissingCredentialsError, SourceError, UserNotFoundError } from './errors.js';
import { combineTagWeights } from './tag-weights.js';
import { createListen } from '../listens.js';

// Last.fm and Libre.fm both speak the AudioScrobbler 2.0 API, so one adapter
// serves them: the base URL and the credential rules are the only differences.
// Libre.fm answers without an API key, Last.fm requires a Pro-backed one.

function normalizeArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

// AudioScrobbler returns images smallest first, so reversing gives the largest.
function imageUrls(imageField) {
  return normalizeArray(imageField)
    .map((entry) => entry?.['#text'] || '')
    .filter(Boolean)
    .reverse();
}

/**
 * Reads the error of an AudioScrobbler response. Last.fm sends
 * `{ error: 33, message: "…" }`; Libre.fm wraps it as
 * `{ error: { "#text": "…", code: "6" } }`, so both shapes are normalised here.
 */
export function audioscrobblerError(data) {
  const raw = data?.error;
  if (!raw) return null;
  if (typeof raw === 'object') {
    return { code: Number(raw.code), message: String(raw['#text'] || raw.message || '') };
  }
  return { code: Number(raw), message: String(data?.message || '') };
}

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
 * Maps an AudioScrobbler error body onto a message a visitor can act on.
 * `hint` is appended for the credentials failures (Last.fm adds the Pro note).
 */
export function audioscrobblerErrorMessage(code, message, { label = 'Last.fm', hint = '' } = {}) {
  const tail = hint ? ` ${hint}` : '';
  if (code === 33) {
    return `${message || `${label} refused this API key`} (code 33).${tail}`;
  }
  if (code === 10 || code === 26) {
    return `${message || `${label} rejected the API key`} (code ${code}).${tail}`;
  }
  if (code === 29) {
    return `${label} rate limit exceeded. Try again in a few minutes.`;
  }
  return `${message || `${label} API error`} (code ${code})`;
}

/**
 * Creates an AudioScrobbler-compatible source.
 *
 * @param {object} options
 * @param {string} options.id            adapter id (`lastfm`, `librefm`)
 * @param {string} options.baseUrl       API root, for example `https://libre.fm/2.0`
 * @param {string} options.label         display name used in error messages
 * @param {string} options.username      account to read
 * @param {string} [options.apiKey]      only for networks that require one
 * @param {boolean} [options.requiresApiKey]
 * @param {string} [options.hint]        appended to credential failures
 * @param {string} [options.missingCredentialsMessage]
 */
export function createAudioscrobblerSource({
  id,
  baseUrl,
  label,
  username,
  apiKey = '',
  requiresApiKey = true,
  hint = '',
  missingCredentialsMessage,
}) {
  const user = (username || '').trim();
  const key = (apiKey || '').trim();

  function ensureCredentials() {
    if (!user || (requiresApiKey && !key)) {
      throw new MissingCredentialsError(
        missingCredentialsMessage ||
          `${label} requires a username${requiresApiKey ? ' and an API key' : ''}.`
      );
    }
  }

  async function call(params, methodLabel, { signal } = {}) {
    ensureCredentials();

    let data;
    try {
      const query = { ...params, format: 'json' };
      if (requiresApiKey) query.api_key = key;
      ({ data } = await getJson(baseUrl, { params: query, label: methodLabel, signal }));
    } catch (error) {
      // A blocked read answers a 4xx status with the usual JSON error body.
      const body = error.body;
      if (!audioscrobblerError(body)) throw error;
      data = body;
    }

    const failure = audioscrobblerError(data);
    if (failure) {
      const { code, message } = failure;
      // Code 6 means "no such user" on the account methods, but Libre.fm also
      // uses it for "no tags for this artist", which is not a failure at all.
      if (code === 6 && methodLabel.includes('user.')) {
        throw new UserNotFoundError(`${label} user "${user}" was not found.`);
      }
      throw new SourceError(
        audioscrobblerErrorMessage(code, message, { label, hint }),
        `${id}_${Number.isFinite(code) ? code : 'error'}`
      );
    }

    return data;
  }

  async function fetchArtistTags(artists = []) {
    const responses = await Promise.all(
      artists.slice(0, 50).map(async (artist) => {
        try {
          const data = await call(
            { method: 'artist.getTopTags', artist: artist.name },
            `${label} artist.getTopTags`
          );
          return { artist, data };
        } catch {
          // One artist without tags must not empty the whole cloud.
          return { artist, data: null };
        }
      })
    );

    return responses.map(({ artist, data }) => ({
      name: artist.name,
      // AudioScrobbler also publishes a 0–100 vote count per tag; keep it so a
      // strong tag outweighs a weak one from the same artist.
      tags: normalizeArray(data?.toptags?.tag)
        .slice(0, 50)
        .map((tag) => ({ name: String(tag?.name || '').trim(), weight: Number(tag?.count) || 1 }))
        .filter((tag) => tag.name),
    }));
  }

  return {
    id,
    requiresApiKey,

    async getUserInfo() {
      const data = await call({ method: 'user.getInfo', user }, `${label} user.getInfo`);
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
          `${label} user.getRecentTracks`,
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
      const data = await call({ method: 'artist.getInfo', artist: name, user }, `${label} artist.getInfo`);
      return imageUrls(data.artist?.image);
    },

    async getAlbumArtwork({ artist, name }) {
      if (!artist || !name) return [];
      const data = await call(
        { method: 'album.getInfo', artist, album: name, user },
        `${label} album.getInfo`
      );
      return imageUrls(data.album?.image);
    },

    async getTrackArtwork({ artist, name }) {
      if (!artist || !name) return [];
      const data = await call(
        { method: 'track.getInfo', artist, track: name, user },
        `${label} track.getInfo`
      );
      return [...imageUrls(data.track?.album?.image), ...imageUrls(data.track?.image)];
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

    // Neither network has a MusicBrainz genre vocabulary: its whole tag ranking
    // is the genre pool, so the "also include tags" switch has nothing extra.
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
