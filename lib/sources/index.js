import { createLastfmSource } from './lastfm.js';
import { createLibrefmSource } from './librefm.js';
import { createListenbrainzSource } from './listenbrainz.js';
import { createSpotifyImportSource } from './spotify-import.js';

const FACTORIES = {
  listenbrainz: createListenbrainzSource,
  lastfm: createLastfmSource,
  librefm: createLibrefmSource,
  'spotify-import': createSpotifyImportSource,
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
 *   getTagPool(artists)?                     -> { genres: [{ name, count }], tags: [{ name, count }] }
 *   getAlbumTags(albums)?                    -> [{ name, playcount, tags: [{ name, weight }] }]
 *   getTrackTags(tracks)?                    -> [{ name, playcount, tags: [{ name, weight }] }]
 *
 * `getTagPool` is optional: the monthly story uses it to offer the
 * "also include tags" switch, while `/stats`, the wrapped deck and the genre
 * bars keep reading `getTopTags` (genres only). A source without it is treated
 * as having no extra tags.
 *
 * `getAlbumTags` and `getTrackTags` are optional too: `/stats` passes
 * `[{ name, playcount, mbid }]` for its top releases and recordings and shows
 * the ranking only for the adapters that answer. Missing MBIDs are skipped, not
 * guessed, and the call is capped and cached by the adapter.
 *
 * Discovery methods are optional and every one of them fails soft (an empty
 * array, never a thrown error):
 *
 *   getSimilarArtists({ seeds })   -> [{ seed, name, artistMbid, score }]
 *   getArtistAlbums({ name })      -> [{ name, artist, year, deezerId, imageUrl }]
 *   getRecommendedTracks({ count })-> [{ recordingMbid, score, latestListenedAt }]
 *   getRadioRecordings({ seedMbid })-> [{ recordingMbid, artist, artistMbid, totalListenCount }]
 *   getRecordingMetadata({ mbids })-> [{ recordingMbid, name, artist, release, releaseMbid, imageUrl }]
 *
 * A source without `getSimilarArtists` hides the whole discovery block; the
 * other methods only fill their own slot. Last.fm implements none of them.
 */
export function createSource(name, credentials = {}) {
  const id = resolveSourceName(name);
  return FACTORIES[id](credentials);
}

export * from './errors.js';
