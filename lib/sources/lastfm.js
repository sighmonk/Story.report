import {
  audioscrobblerErrorMessage,
  createAudioscrobblerSource,
  normalizeRecentTrack,
} from './audioscrobbler.js';

const API_BASE_URL = 'https://ws.audioscrobbler.com/2.0';

// Since 1 December 2026 a Last.fm API key only works while its owner holds a
// Last.fm Pro subscription. Only the scrobbling and auth methods are exempt, so
// every read method this adapter uses requires Pro.
export const PRO_REQUIRED_HINT =
  'A Last.fm API key now requires a Last.fm Pro subscription. ' +
  'ListenBrainz needs no API key at all — see https://listenbrainz.org/settings/import/ ' +
  'to bring your history across.';

export function lastfmErrorMessage(code, message) {
  return audioscrobblerErrorMessage(code, message, { label: 'Last.fm', hint: PRO_REQUIRED_HINT });
}

/**
 * Last.fm adapter (legacy).
 *
 * Reads require a Pro-backed API key; the CLI and the web UI both pass the
 * visitor's own credentials, never a shared instance key for anonymous users.
 */
export function createLastfmSource({ username, apiKey } = {}) {
  return createAudioscrobblerSource({
    id: 'lastfm',
    baseUrl: API_BASE_URL,
    label: 'Last.fm',
    username,
    apiKey,
    requiresApiKey: true,
    hint: PRO_REQUIRED_HINT,
    missingCredentialsMessage: `Last.fm requires a username and an API key. ${PRO_REQUIRED_HINT}`,
  });
}

export { normalizeRecentTrack };
