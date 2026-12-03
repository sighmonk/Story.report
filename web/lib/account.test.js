import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ACCOUNT_STORAGE_KEY,
  ACCOUNT_USERNAME_MAX,
  ACCOUNT_VERSION,
  LEGACY_ACCOUNT_KEYS,
  forgetAccount,
  migrateLegacyAccount,
  readAccount,
  saveAccount,
  validateAccount,
} from './account.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function stored(storage) {
  const raw = storage.getItem(ACCOUNT_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

const throwingStorage = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
  removeItem() {
    throw new Error('blocked');
  },
};

describe('validateAccount', () => {
  it('keeps the known sources with a trimmed username', () => {
    assert.deepEqual(
      validateAccount({
        source: 'lastfm',
        usernames: { listenbrainz: '  maja ', lastfm: 'dj', spotify: 'nope', other: 7 },
      }),
      { source: 'lastfm', usernames: { listenbrainz: 'maja', lastfm: 'dj' } }
    );
  });

  it('rejects an unknown source and an account without usernames', () => {
    assert.equal(validateAccount({ source: 'spotify', usernames: { lastfm: 'dj' } }), null);
    assert.equal(validateAccount({ source: 'lastfm', usernames: { lastfm: '   ' } }), null);
    assert.equal(validateAccount(null), null);
    assert.equal(validateAccount('dj'), null);
  });
});

describe('readAccount / saveAccount', () => {
  it('remembers the last username per source', () => {
    const storage = memoryStorage();
    assert.equal(saveAccount(storage, { source: 'listenbrainz', username: ' maja ' }), true);
    assert.equal(saveAccount(storage, { source: 'lastfm', username: 'dj' }), true);

    assert.deepEqual(readAccount(storage), {
      source: 'lastfm',
      usernames: { listenbrainz: 'maja', lastfm: 'dj' },
    });
    assert.equal(stored(storage).version, ACCOUNT_VERSION);
    assert.equal(stored(storage).usernames.listenbrainz, 'maja');
  });

  it('never writes an API key or any extra field', () => {
    const storage = memoryStorage();
    saveAccount(storage, { source: 'lastfm', username: 'dj', apiKey: 'secret' });
    const entry = stored(storage);
    assert.deepEqual(Object.keys(entry).sort(), ['source', 'updatedAt', 'usernames', 'version']);
    assert.equal(JSON.stringify(entry).includes('secret'), false);
  });

  it('refuses an unknown source, an empty username or an over-long one', () => {
    const storage = memoryStorage();
    assert.equal(saveAccount(storage, { source: 'spotify', username: 'maja' }), false);
    assert.equal(saveAccount(storage, { source: 'lastfm', username: '   ' }), false);
    assert.equal(
      saveAccount(storage, { source: 'lastfm', username: 'x'.repeat(ACCOUNT_USERNAME_MAX + 1) }),
      false
    );
    assert.equal(storage.getItem(ACCOUNT_STORAGE_KEY), null);
  });

  it('clears a corrupted entry instead of throwing', () => {
    const storage = memoryStorage({ [ACCOUNT_STORAGE_KEY]: '{not json' });
    assert.equal(readAccount(storage), null);
    assert.equal(storage.getItem(ACCOUNT_STORAGE_KEY), null);
  });

  it('clears an entry from another version', () => {
    const storage = memoryStorage({
      [ACCOUNT_STORAGE_KEY]: JSON.stringify({ version: 99, source: 'lastfm', usernames: { lastfm: 'dj' } }),
    });
    assert.equal(readAccount(storage), null);
    assert.equal(storage.getItem(ACCOUNT_STORAGE_KEY), null);
  });

  it('drops invalid fields and removes an entry left without a username', () => {
    const storage = memoryStorage({
      [ACCOUNT_STORAGE_KEY]: JSON.stringify({
        version: ACCOUNT_VERSION,
        source: 'lastfm',
        usernames: { listenbrainz: '', lastfm: 42 },
      }),
    });
    assert.equal(readAccount(storage), null);
    assert.equal(storage.getItem(ACCOUNT_STORAGE_KEY), null);
  });

  it('survives storage that refuses every operation', () => {
    assert.equal(readAccount(throwingStorage), null);
    assert.equal(saveAccount(throwingStorage, { source: 'lastfm', username: 'dj' }), false);
    assert.equal(forgetAccount(throwingStorage), false);
    assert.equal(migrateLegacyAccount(throwingStorage), null);
  });
});

describe('forgetAccount', () => {
  it('removes the shared entry and every legacy key', () => {
    const storage = memoryStorage({
      [ACCOUNT_STORAGE_KEY]: JSON.stringify({
        version: ACCOUNT_VERSION,
        source: 'lastfm',
        usernames: { lastfm: 'dj' },
      }),
      [LEGACY_ACCOUNT_KEYS.source]: 'lastfm',
      [LEGACY_ACCOUNT_KEYS.listenbrainzUsername]: 'maja',
      [LEGACY_ACCOUNT_KEYS.lastfmCreds]: JSON.stringify({ username: 'dj', apiKey: 'secret' }),
    });
    assert.equal(forgetAccount(storage), true);
    assert.equal(storage.map.size, 0);
  });
});

describe('migrateLegacyAccount', () => {
  it('imports the old usernames, drops the old API key and removes the legacy keys', () => {
    const storage = memoryStorage({
      [LEGACY_ACCOUNT_KEYS.source]: 'lastfm',
      [LEGACY_ACCOUNT_KEYS.listenbrainzUsername]: 'maja',
      [LEGACY_ACCOUNT_KEYS.lastfmCreds]: JSON.stringify({ username: 'dj', apiKey: 'secret' }),
      [LEGACY_ACCOUNT_KEYS.legacyLastfmCreds]: JSON.stringify({ username: 'dj', apiKey: 'older' }),
    });

    assert.deepEqual(migrateLegacyAccount(storage), {
      source: 'lastfm',
      usernames: { listenbrainz: 'maja', lastfm: 'dj' },
    });

    const entry = stored(storage);
    assert.equal(JSON.stringify(entry).includes('secret'), false);
    assert.equal(JSON.stringify(entry).includes('older'), false);
    for (const key of Object.values(LEGACY_ACCOUNT_KEYS)) {
      assert.equal(storage.getItem(key), null);
    }
  });

  it('derives the source when the old entry forgot it', () => {
    const storage = memoryStorage({
      [LEGACY_ACCOUNT_KEYS.listenbrainzUsername]: 'maja',
    });
    assert.deepEqual(migrateLegacyAccount(storage), {
      source: 'listenbrainz',
      usernames: { listenbrainz: 'maja' },
    });
  });

  it('keeps the existing shared entry and still removes the legacy keys', () => {
    const existing = JSON.stringify({
      version: ACCOUNT_VERSION,
      source: 'listenbrainz',
      usernames: { listenbrainz: 'current' },
    });
    const storage = memoryStorage({
      [ACCOUNT_STORAGE_KEY]: existing,
      [LEGACY_ACCOUNT_KEYS.lastfmCreds]: JSON.stringify({ username: 'dj', apiKey: 'secret' }),
    });

    assert.deepEqual(migrateLegacyAccount(storage), {
      source: 'listenbrainz',
      usernames: { listenbrainz: 'current' },
    });
    assert.equal(storage.getItem(LEGACY_ACCOUNT_KEYS.lastfmCreds), null);
    assert.equal(storage.getItem(ACCOUNT_STORAGE_KEY), existing);
  });

  it('returns null when nothing was remembered before', () => {
    const storage = memoryStorage();
    assert.equal(migrateLegacyAccount(storage), null);
    assert.equal(storage.map.size, 0);
  });
});
