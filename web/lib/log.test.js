import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { formatLogLine, sanitizeFields } from './log.js';

describe('sanitizeFields', () => {
  it('drops credential-shaped and identity fields', () => {
    const fields = sanitizeFields({
      apiKey: 'secret',
      token: 'secret',
      username: 'someone',
      credentials: { apiKey: 'secret' },
      source: 'listenbrainz',
      status: 200,
    });
    assert.deepEqual(fields, { source: 'listenbrainz', status: 200 });
  });

  it('keeps scalars only and truncates long strings', () => {
    const fields = sanitizeFields({
      error: 'x'.repeat(300),
      nested: { a: 1 },
      list: [1, 2],
      ok: true,
      count: 3,
      empty: null,
    });
    assert.equal(fields.error.length, 201);
    assert.equal(fields.nested, undefined);
    assert.equal(fields.list, undefined);
    assert.equal(fields.ok, true);
    assert.equal(fields.count, 3);
    assert.equal(fields.empty, undefined);
  });
});

describe('formatLogLine', () => {
  it('emits one JSON object with a timestamp and no credentials', () => {
    const line = formatLogLine('info', 'render.start', { source: 'lastfm', apiKey: 'abc' }, 0);
    const parsed = JSON.parse(line);
    assert.deepEqual(parsed, {
      ts: new Date(0).toISOString(),
      level: 'info',
      event: 'render.start',
      source: 'lastfm',
    });
  });
});
