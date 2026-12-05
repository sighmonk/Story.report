/**
 * The data sources the web UI offers.
 *
 * One list so the generator, the statistics page, the wrapped deck and the API
 * routes cannot drift apart. `spotify-import` is not an account: it reads the
 * history the browser parsed from a Spotify export and uploaded for this run.
 */

export const SOURCE_OPTIONS = [
  { id: 'listenbrainz', label: 'ListenBrainz', hint: 'Free, no API key needed' },
  { id: 'librefm', label: 'Libre.fm', hint: 'Free, no API key needed' },
  { id: 'lastfm', label: 'Last.fm (legacy)', hint: 'Requires a Last.fm Pro API key' },
  { id: 'spotify-import', label: 'Spotify export', hint: 'Import your Extended streaming history' },
];

export const SOURCE_IDS = SOURCE_OPTIONS.map((option) => option.id);

export const DEFAULT_SOURCE = 'listenbrainz';

export function normalizeSource(value) {
  const source = String(value || '').trim().toLowerCase();
  return SOURCE_IDS.includes(source) ? source : DEFAULT_SOURCE;
}

/** Only the legacy Last.fm path takes an API key. */
export function requiresApiKey(source) {
  return normalizeSource(source) === 'lastfm';
}

/** Sources whose reads come from an uploaded file, not from an account. */
export function isImportSource(source) {
  return normalizeSource(source) === 'spotify-import';
}

export function sourceLabel(source) {
  const id = normalizeSource(source);
  return SOURCE_OPTIONS.find((option) => option.id === id)?.label || 'ListenBrainz';
}
