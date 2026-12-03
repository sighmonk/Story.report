import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_WORDCLOUD_TAG_COUNT, buildCloudPalette, mergeCloudTags, normalizeWordCloudTagCount } from './wordcloud.js';

describe('normalizeWordCloudTagCount', () => {
  it('defaults to 30 words', () => {
    assert.equal(DEFAULT_WORDCLOUD_TAG_COUNT, 30);
    assert.equal(normalizeWordCloudTagCount(undefined), 30);
    assert.equal(normalizeWordCloudTagCount(''), 30);
  });

  it('accepts every value in 1…30', () => {
    assert.equal(normalizeWordCloudTagCount('1'), 1);
    assert.equal(normalizeWordCloudTagCount('30'), 30);
    assert.equal(normalizeWordCloudTagCount(12), 12);
  });

  it('ignores out-of-range and malformed values', () => {
    assert.equal(normalizeWordCloudTagCount('0'), 30);
    assert.equal(normalizeWordCloudTagCount('31'), 30);
    assert.equal(normalizeWordCloudTagCount('-5'), 30);
    assert.equal(normalizeWordCloudTagCount('many'), 30);
    assert.equal(normalizeWordCloudTagCount('12.5'), 30);
    assert.equal(normalizeWordCloudTagCount(12.5), 30);
  });
});

describe('buildCloudPalette', () => {
  function rgb(hex) {
    return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  }

  function contrast(left, right) {
    const luminance = ([r, g, b]) => {
      const linear = (channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    };
    const a = luminance(rgb(left));
    const b = luminance(rgb(right));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  it('returns one colour per word with the accent first', () => {
    const palette = buildCloudPalette('#e8d5a3', '#0f0f0f', 3);
    assert.equal(palette.length, 3);
    assert.equal(palette[0], '#e8d5a3');
    assert.notEqual(palette[2], palette[0]);
  });

  it('darkens toward a dark background and fades toward white on a light one', () => {
    const dark = buildCloudPalette('#ffffff', '#000000', 2);
    assert.equal(dark[0], '#ffffff');
    assert.ok(Number.parseInt(dark[1].slice(1), 16) < 0x808080);

    const light = buildCloudPalette('#000000', '#ffffff', 2);
    assert.equal(light[0], '#000000');
    assert.ok(Number.parseInt(light[1].slice(1), 16) > 0x808080);
  });

  it('keeps the accent hue in the faded words', () => {
    const palette = buildCloudPalette('#e8d5a3', '#0f0f0f', 3);
    const [r, g, b] = [1, 3, 5].map((index) =>
      Number.parseInt(palette[2].slice(index, index + 2), 16)
    );
    assert.ok(r > g && g > b, `expected a beige fade, got ${palette[2]}`);
  });

  it('keeps the November top-track preset legible in one warm hue', () => {
    const background = '#0a0908';
    const palette = buildCloudPalette('#a67e73', background, 30);
    for (const colour of palette) {
      assert.ok(contrast(colour, background) >= 3.0, `${colour} on ${background}`);
    }
    const last = palette.at(-1);
    const [r, g, b] = rgb(last);
    assert.ok(r > g && g > b, `expected the accent hue, got ${last}`);
    assert.ok(Math.max(r, g, b) < 240, `expected no near-white jump, got ${last}`);
  });

  it('keeps a dark accent legible on a light page', () => {
    const background = '#d4cad3';
    const palette = buildCloudPalette('#604842', background, 30);
    for (const colour of palette) {
      assert.ok(contrast(colour, background) >= 3.0, `${colour} on ${background}`);
    }
  });

  it('returns an empty list for no words and survives malformed colours', () => {
    assert.deepEqual(buildCloudPalette('#e8d5a3', '#0f0f0f', 0), []);
    assert.equal(buildCloudPalette('nope', 'nope', 1).length, 1);
  });
});

describe('mergeCloudTags', () => {
  it('merges genres and tags heaviest first', () => {
    const merged = mergeCloudTags(
      [{ name: 'hip hop', count: 10 }],
      [{ name: 'ofwgkta', count: 12 }]
    );
    assert.deepEqual(merged, [
      { name: 'ofwgkta', count: 12 },
      { name: 'hip hop', count: 10 },
    ]);
  });

  it('keeps the genre spelling when both pools carry the same name', () => {
    const merged = mergeCloudTags(
      [{ name: 'Hip Hop', count: 4 }],
      [{ name: 'hip hop', count: 6 }]
    );
    assert.deepEqual(merged, [{ name: 'Hip Hop', count: 10 }]);
  });

  it('caps the list and ignores empty entries', () => {
    const merged = mergeCloudTags(
      [{ name: 'a', count: 2 }, { name: '', count: 5 }, { name: 'b', count: 1 }],
      [{ name: 'c', count: 0 }, { name: 'd', count: 3 }],
      2
    );
    assert.deepEqual(merged, [
      { name: 'd', count: 3 },
      { name: 'a', count: 2 },
    ]);
  });
});
