/**
 * Pure predicates for the account fields on the generator screen, kept out of
 * the component so the keyboard rules stay testable.
 */

/** True when the keyboard event is Enter (not the numpad-specific variants). */
export function isEnterKey(event) {
  return Boolean(event) && event.key === 'Enter';
}

/**
 * Whether pressing Enter may start the same flow as **Check & Generate**.
 * Mirrors the disabled state of the button: no account, no Last.fm key or a
 * request already in flight all make the key a no-op.
 */
export function canStartCheck({
  credState = 'idle',
  isLoading = false,
  username = '',
  apiKey = '',
  source = 'listenbrainz',
} = {}) {
  if (credState === 'checking' || isLoading) return false;
  if (!String(username).trim()) return false;
  if (source === 'lastfm' && !String(apiKey).trim()) return false;
  return true;
}
