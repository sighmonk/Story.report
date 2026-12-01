import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { interpretGenerateResponse } from './generate-response.js';

describe('interpretGenerateResponse', () => {
  it('reports a normal render as done', () => {
    assert.deepEqual(interpretGenerateResponse({ ok: true }), { state: 'done' });
  });

  // The queue answers a replaced pending job with ok + superseded, but nothing
  // was rendered for it; claiming success is the bug this helper prevents.
  it('treats a superseded request as still in flight', () => {
    assert.deepEqual(interpretGenerateResponse({ ok: true, superseded: true }), {
      state: 'inflight',
    });
  });

  it('surfaces the server error', () => {
    assert.deepEqual(interpretGenerateResponse({ ok: false, error: 'Render timed out' }), {
      state: 'error',
      error: 'Render timed out',
    });
  });

  it('never treats a missing or malformed body as success', () => {
    assert.equal(interpretGenerateResponse(null).state, 'error');
    assert.equal(interpretGenerateResponse(undefined).state, 'error');
    assert.equal(interpretGenerateResponse({}).state, 'error');
  });
});
