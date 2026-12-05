import test from 'node:test';
import assert from 'node:assert/strict';

import { createLibrefmSource } from './librefm.js';
import { audioscrobblerError } from './audioscrobbler.js';
import { MissingCredentialsError } from './errors.js';

test('Libre.fm needs no API key', () => {
  const source = createLibrefmSource({ username: 'rj' });

  assert.equal(source.id, 'librefm');
  assert.equal(source.requiresApiKey, false);
});

test('Libre.fm rejects a missing username', async () => {
  const source = createLibrefmSource({ username: '  ' });

  await assert.rejects(source.getUserInfo(), MissingCredentialsError);
});

test('reads both AudioScrobbler error shapes', () => {
  assert.deepEqual(audioscrobblerError({ error: 33, message: 'Pro Required' }), {
    code: 33,
    message: 'Pro Required',
  });
  assert.deepEqual(audioscrobblerError({ error: { '#text': 'No tags for this artist', code: '6' } }), {
    code: 6,
    message: 'No tags for this artist',
  });
  assert.equal(audioscrobblerError({ recenttracks: {} }), null);
});
