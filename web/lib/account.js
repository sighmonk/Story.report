/**
 * Remembers which account the visitor used, so `/app`, `/stats` and `/wrapped`
 * do not ask for the same username three times.
 *
 * Only the source and the usernames live here: never an API key, token or
 * avatar. Everything read back from localStorage is validated, so a hand-edited
 * or corrupted entry can never break a form — invalid fields are dropped and an
 * unreadable entry is cleared.
 */

export const ACCOUNT_STORAGE_KEY = 'sr_account_v1';
export const ACCOUNT_VERSION = 1;
export const ACCOUNT_SOURCES = ['listenbrainz', 'lastfm', 'librefm'];
export const ACCOUNT_USERNAME_MAX = 100;

/** Keys written by older versions of the generator; read once, then deleted. */
export const LEGACY_ACCOUNT_KEYS = {
  source: 'storyreport.source',
  listenbrainzUsername: 'storyreport.listenbrainz-username',
  lastfmCreds: 'storyreport.lastfm-creds.v2',
  // Even older shape that also stored the API key.
  legacyLastfmCreds: 'storyreport.lastfm-creds',
};

const KNOWN_SOURCES = new Set(ACCOUNT_SOURCES);

function isKnownSource(value) {
  return KNOWN_SOURCES.has(value);
}

function cleanUsername(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed && trimmed.length <= ACCOUNT_USERNAME_MAX ? trimmed : '';
}

/** Keeps only the known sources with a valid, non-empty username. */
export function validateAccount(raw) {
  if (!raw || typeof raw !== 'object' || !isKnownSource(raw.source)) return null;
  const rawUsernames = raw.usernames && typeof raw.usernames === 'object' ? raw.usernames : {};
  const usernames = {};
  for (const source of ACCOUNT_SOURCES) {
    const username = cleanUsername(rawUsernames[source]);
    if (username) usernames[source] = username;
  }
  if (Object.keys(usernames).length === 0) return null;
  return { source: raw.source, usernames };
}

function removeQuietly(storage, key) {
  try {
    storage.removeItem(key);
  } catch {
    // storage may be unavailable
  }
}

function writeAccount(storage, source, usernames) {
  try {
    storage.setItem(
      ACCOUNT_STORAGE_KEY,
      JSON.stringify({
        version: ACCOUNT_VERSION,
        source,
        usernames,
        updatedAt: new Date().toISOString(),
      })
    );
    return true;
  } catch {
    return false;
  }
}

/** Returns `{ source, usernames }` or null; a corrupted entry is removed. */
export function readAccount(storage) {
  let raw;
  try {
    raw = storage.getItem(ACCOUNT_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    removeQuietly(storage, ACCOUNT_STORAGE_KEY);
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || parsed.version !== ACCOUNT_VERSION) {
    removeQuietly(storage, ACCOUNT_STORAGE_KEY);
    return null;
  }

  const account = validateAccount(parsed);
  if (!account) removeQuietly(storage, ACCOUNT_STORAGE_KEY);
  return account;
}

/**
 * Stores the source and its username, keeping the username remembered for the
 * other source. Returns false when the input is unusable or storage refuses.
 */
export function saveAccount(storage, { source, username } = {}) {
  if (!isKnownSource(source)) return false;
  const clean = cleanUsername(username);
  if (!clean) return false;

  const current = readAccount(storage);
  const usernames = { ...(current ? current.usernames : {}), [source]: clean };
  return writeAccount(storage, source, usernames);
}

export function forgetAccount(storage) {
  let ok = true;
  for (const key of [ACCOUNT_STORAGE_KEY, ...Object.values(LEGACY_ACCOUNT_KEYS)]) {
    try {
      storage.removeItem(key);
    } catch {
      ok = false;
    }
  }
  return ok;
}

function readLegacy(storage) {
  const usernames = {};
  let source = '';

  try {
    const savedSource = storage.getItem(LEGACY_ACCOUNT_KEYS.source);
    if (isKnownSource(savedSource)) source = savedSource;

    const listenbrainz = cleanUsername(
      storage.getItem(LEGACY_ACCOUNT_KEYS.listenbrainzUsername)
    );
    if (listenbrainz) usernames.listenbrainz = listenbrainz;

    const rawCreds = storage.getItem(LEGACY_ACCOUNT_KEYS.lastfmCreds);
    if (rawCreds) {
      try {
        const lastfm = cleanUsername(JSON.parse(rawCreds)?.username);
        if (lastfm) usernames.lastfm = lastfm;
      } catch {
        // ignore a malformed legacy entry
      }
    }
  } catch {
    return null;
  }

  if (!source) {
    if (usernames.listenbrainz) source = 'listenbrainz';
    else if (usernames.lastfm) source = 'lastfm';
  }
  if (!source || Object.keys(usernames).length === 0) return null;
  return { source, usernames };
}

/**
 * Moves the account remembered by an older version into `sr_account_v1` and
 * deletes every legacy key, including the opt-in entry that held the API key.
 * Returns the account now in effect (the existing one wins).
 */
export function migrateLegacyAccount(storage) {
  const existing = readAccount(storage);
  const legacy = existing ? null : readLegacy(storage);
  const account = legacy ? validateAccount(legacy) : null;

  if (account) writeAccount(storage, account.source, account.usernames);
  for (const key of Object.values(LEGACY_ACCOUNT_KEYS)) removeQuietly(storage, key);

  return existing || account;
}
