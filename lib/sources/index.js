import { createLastfmSource } from './lastfm.js';
import { createListenbrainzSource } from './listenbrainz.js';

const FACTORIES = {
  listenbrainz: createListenbrainzSource,
  lastfm: createLastfmSource,
};

export const SOURCE_IDS = Object.keys(FACTORIES);
export const DEFAULT_SOURCE = 'listenbrainz';

export function resolveSourceName(value) {
  const name = String(value || '').trim().toLowerCase();
  if (!name) return DEFAULT_SOURCE;
  if (!FACTORIES[name]) {
    throw new Error(
      `Unknown source "${value}". Supported sources: ${SOURCE_IDS.join(', ')}.`
    );
  }
  return name;
}

/**
 * Creates a source adapter. Every adapter implements the same interface:
 *
 *   id, requiresApiKey,
 *   getUserInfo()                            -> { username, totalListens }
 *   getListens({ from, to })                 -> Listen[]
 *   getArtistArtwork({ name, artistMbid })   -> string[]
 *   getAlbumArtwork({ artist, name })        -> string[]
 *   getTrackArtwork({ artist, name })        -> string[]
 *   getTopTags(artists)                      -> [{ name, count }]
 */
export function createSource(name, credentials = {}) {
  const id = resolveSourceName(name);
  return FACTORIES[id](credentials);
}

export * from './errors.js';
