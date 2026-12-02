import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { jsonRoute } from './route-error.js';

describe('jsonRoute', () => {
  it('passes a normal answer through', async () => {
    const handler = jsonRoute(async () => Response.json({ ok: true }), 'test');
    const response = await handler(new Request('https://example.test'), {});
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  });

  it('turns an exception into a JSON 500 instead of an HTML error page', async () => {
    const handler = jsonRoute(async () => {
      throw new Error('typst died');
    }, 'test');
    const response = await handler(new Request('https://example.test'), {});

    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: 'The server could not complete the request.',
    });
  });
});
