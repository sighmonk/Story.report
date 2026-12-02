import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readJsonResponse } from './http-json.js';

describe('readJsonResponse', () => {
  it('parses a JSON body', async () => {
    const response = new Response(JSON.stringify({ ok: true, value: 1 }), { status: 200 });
    assert.deepEqual(await readJsonResponse(response), {
      ok: true,
      data: { ok: true, value: 1 },
    });
  });

  it('reports an HTML server error instead of throwing a parse error', async () => {
    const response = new Response('<!DOCTYPE html><html><body>Internal error</body></html>', {
      status: 500,
    });
    const result = await readJsonResponse(response);

    assert.equal(result.ok, false);
    assert.equal(result.status, 500);
    assert.equal(
      result.error,
      'The server could not complete the request (HTTP 500). Check the server status.'
    );
  });

  it('explains a non-JSON answer for a client status', async () => {
    const result = await readJsonResponse(new Response('Not found', { status: 404 }));
    assert.equal(result.ok, false);
    assert.match(result.error, /HTTP 404/);
  });

  it('treats an empty body as an unexpected response', async () => {
    const result = await readJsonResponse(new Response('', { status: 502 }));
    assert.equal(result.ok, false);
    assert.match(result.error, /HTTP 502/);
  });
});
