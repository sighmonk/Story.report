import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FONT_CACHE_TTL_MS, clearFontCache, readFontCache, writeFontCache } from './fonts-cache.js';

describe('font cache', () => {
  it('serves a fresh listing until the TTL elapses', () => {
    clearFontCache();
    writeFontCache({ ok: true, fonts: ['Inter'] }, 1_000);

    assert.deepEqual(readFontCache(1_000), { ok: true, fonts: ['Inter'] });
    assert.deepEqual(readFontCache(1_000 + FONT_CACHE_TTL_MS - 1), { ok: true, fonts: ['Inter'] });
    assert.equal(readFontCache(1_000 + FONT_CACHE_TTL_MS + 1), null);
  });

  it('is cleared by a successful download', () => {
    writeFontCache({ ok: true, fonts: ['Inter'] }, 1_000);
    clearFontCache();
    assert.equal(readFontCache(1_000), null);
  });
});
