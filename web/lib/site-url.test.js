import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_SITE_URL, resolveSiteUrl } from './site-url.js';

describe('resolveSiteUrl', () => {
  it('uses a valid absolute http(s) origin', () => {
    assert.equal(resolveSiteUrl('https://report.example.com').href, 'https://report.example.com/');
    assert.equal(resolveSiteUrl('  http://localhost:3000  ').href, 'http://localhost:3000/');
  });

  it('falls back to the public origin when the value is missing', () => {
    for (const value of ['', '   ', null, undefined]) {
      assert.equal(resolveSiteUrl(value).href, `${DEFAULT_SITE_URL}/`, String(value));
    }
  });

  it('falls back to the public origin for an unusable value', () => {
    for (const value of ['not a url', 'ftp://report.example.com', 'report.example.com']) {
      assert.equal(resolveSiteUrl(value).href, `${DEFAULT_SITE_URL}/`, value);
    }
  });
});
