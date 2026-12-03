import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEMO_ASSET_COUNT, DEMO_LOOKS } from './showcase-demo.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

function assetFile(url) {
  return path.join(publicDir, url.replace(/^\//, ''));
}

describe('showcase demo manifest', () => {
  it('describes three looks with three accent variants each', () => {
    assert.equal(DEMO_LOOKS.length, 3);
    for (const look of DEMO_LOOKS) {
      assert.equal(look.variants.length, 3);
      assert.match(look.background, /^#[0-9a-f]{6}$/i);
      assert.ok(look.mosaicArtistCount === 5 || look.mosaicArtistCount === 8);
      const months = new Set();
      for (const variant of look.variants) {
        assert.match(variant.accent, /^#[0-9a-f]{6}$/i);
        assert.ok(variant.album);
        assert.ok(variant.alt.includes(variant.album));
        assert.ok(variant.alt.includes(variant.accentLabel));
        months.add(look.monthLabel);
      }
      assert.equal(months.size, 1);
    }
    assert.equal(DEMO_ASSET_COUNT, 18);
  });

  it('uses unique ids and asset paths', () => {
    const looks = new Set();
    const images = new Set();
    const swatches = new Set();
    for (const look of DEMO_LOOKS) {
      assert.ok(!looks.has(look.id));
      looks.add(look.id);
      for (const variant of look.variants) {
        assert.ok(!images.has(variant.image));
        assert.ok(!swatches.has(variant.swatch));
        images.add(variant.image);
        swatches.add(variant.swatch);
      }
    }
  });

  it('points at committed WebP files', () => {
    for (const look of DEMO_LOOKS) {
      for (const variant of look.variants) {
        for (const url of [variant.image, variant.swatch]) {
          assert.match(url, /\.webp$/);
          assert.ok(fs.existsSync(assetFile(url)), `missing ${url}`);
        }
      }
    }
  });
});
