import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatBytes,
  maxJsonBytes,
  readJsonBody,
  validateAccountInput,
  validateReportInput,
} from './limits.js';

function jsonRequest(body, { headers: extra = {} } = {}) {
  return new Request('http://localhost/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extra },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('maxJsonBytes', () => {
  it('defaults to 8 KB and reads the override', () => {
    assert.equal(maxJsonBytes({}), 8 * 1024);
    assert.equal(maxJsonBytes({ MAX_JSON_BYTES: '2048' }), 2048);
    assert.equal(maxJsonBytes({ MAX_JSON_BYTES: 'nope' }), 8 * 1024);
  });
});

describe('readJsonBody', () => {
  it('parses an object body and treats an empty body as {}', async () => {
    assert.deepEqual((await readJsonBody(jsonRequest({ a: 1 }))).body, { a: 1 });
    assert.deepEqual((await readJsonBody(jsonRequest(''))).body, {});
  });

  it('rejects a declared length above the limit', async () => {
    const request = jsonRequest({ pad: 'x' }, { headers: { 'content-length': '99999' } });
    const result = await readJsonBody(request, { maxBytes: 100 });
    assert.equal(result.ok, false);
    assert.match(result.error, /larger than 100 bytes/);
    assert.equal(result.status, 400);
  });

  it('rejects a streamed body above the limit even without content-length', async () => {
    const request = jsonRequest({ pad: 'x'.repeat(500) });
    const result = await readJsonBody(request, { maxBytes: 64 });
    assert.equal(result.ok, false);
    assert.match(result.error, /larger than 64 bytes/);
  });

  it('rejects malformed JSON and non-objects', async () => {
    assert.match((await readJsonBody(jsonRequest('{oops'))).error, /valid JSON/);
    assert.match((await readJsonBody(jsonRequest('[1,2]'))).error, /JSON object/);
  });
});

describe('validateAccountInput', () => {
  it('requires a username and trims it', () => {
    assert.equal(validateAccountInput({}).ok, false);
    assert.equal(validateAccountInput({ username: '   ' }).ok, false);
    assert.deepEqual(validateAccountInput({ username: ' me ' }).body, {
      username: 'me',
      apiKey: '',
    });
  });

  it('bounds the username and rejects control characters', () => {
    assert.match(validateAccountInput({ username: 'a'.repeat(65) }).error, /at most 64/);
    assert.match(validateAccountInput({ username: 'bad\u0000name' }).error, /control characters/);
  });

  it('requires an API key only when asked', () => {
    assert.equal(validateAccountInput({ username: 'me' }, { requireApiKey: true }).ok, false);
    assert.equal(
      validateAccountInput({ username: 'me', apiKey: 'k' }, { requireApiKey: true }).ok,
      true
    );
  });
});

describe('validateReportInput', () => {
  it('accepts an empty body and returns empty strings', () => {
    const result = validateReportInput({});
    assert.equal(result.ok, true);
    assert.equal(result.body.font, '');
    assert.equal(result.body.from, '');
  });

  it('validates hex colours', () => {
    assert.equal(validateReportInput({ bg: '#aabbcc' }).body.bg, '#aabbcc');
    assert.match(validateReportInput({ accent: 'red' }).error, /#rrggbb/);
  });

  it('validates dates and their order', () => {
    assert.equal(validateReportInput({ from: '2024-02-01', to: '2024-02-29' }).ok, true);
    assert.match(validateReportInput({ from: '2024-02-30' }).error, /real calendar date/);
    assert.match(
      validateReportInput({ from: '2024-03-01', to: '2024-02-01' }).error,
      /must not be after/
    );
  });

  it('bounds the mosaic size and the text colour mode', () => {
    assert.equal(validateReportInput({ mosaicArtistCount: 8 }).body.mosaicArtistCount, 8);
    assert.match(validateReportInput({ mosaicArtistCount: 1 }).error, /between 2 and 10/);
    assert.match(validateReportInput({ mosaicArtistCount: 3.5 }).error, /whole number/);
    assert.equal(validateReportInput({ textColorMode: 'light' }).body.textColorMode, 'light');
    assert.match(validateReportInput({ textColorMode: 'neon' }).error, /textColorMode/);
  });

  it('bounds the tag cloud size to 1…50 words', () => {
    assert.equal(validateReportInput({ wordCloudTagCount: 30 }).body.wordCloudTagCount, 30);
    assert.equal(validateReportInput({ wordCloudTagCount: 1 }).body.wordCloudTagCount, 1);
    assert.equal(validateReportInput({ wordCloudTagCount: 50 }).body.wordCloudTagCount, 50);
    assert.match(validateReportInput({ wordCloudTagCount: 0 }).error, /between 1 and 50/);
    assert.match(validateReportInput({ wordCloudTagCount: 51 }).error, /between 1 and 50/);
    assert.match(validateReportInput({ wordCloudTagCount: 12.5 }).error, /whole number/);
    assert.equal(validateReportInput({}).body.wordCloudTagCount, undefined);
  });

  it('bounds display name and footer lengths', () => {
    assert.match(validateReportInput({ displayName: 'a'.repeat(41) }).error, /displayName/);
    assert.match(validateReportInput({ footer: 'a'.repeat(121) }).error, /footer/);
  });
});

describe('formatBytes', () => {
  it('prints whole kilobytes in the error messages', () => {
    assert.equal(formatBytes(8192), '8 KB');
    assert.equal(formatBytes(500), '500 bytes');
  });
});
