import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { canStartCheck, isEnterKey } from './generator-form.js';

describe('isEnterKey', () => {
  it('matches Enter only', () => {
    assert.equal(isEnterKey({ key: 'Enter' }), true);
    assert.equal(isEnterKey({ key: 'NumpadEnter' }), false);
    assert.equal(isEnterKey({ key: 'a' }), false);
    assert.equal(isEnterKey(null), false);
  });
});

describe('canStartCheck', () => {
  it('needs a username', () => {
    assert.equal(canStartCheck({ username: '' }), false);
    assert.equal(canStartCheck({ username: '   ' }), false);
    assert.equal(canStartCheck({ username: 'maja' }), true);
  });

  it('needs an API key only for Last.fm', () => {
    assert.equal(canStartCheck({ username: 'maja', source: 'listenbrainz' }), true);
    assert.equal(canStartCheck({ username: 'maja', source: 'lastfm' }), false);
    assert.equal(canStartCheck({ username: 'maja', source: 'lastfm', apiKey: 'k' }), true);
  });

  it('does nothing while a request is already running', () => {
    assert.equal(canStartCheck({ username: 'maja', credState: 'checking' }), false);
    assert.equal(canStartCheck({ username: 'maja', isLoading: true }), false);
  });
});
