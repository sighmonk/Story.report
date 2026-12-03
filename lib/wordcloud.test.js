import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_WORDCLOUD_TAG_COUNT,
  normalizeWordCloudTagCount,
  orderCloudWords,
  scaleWordCloudSizes,
} from './wordcloud.js';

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

describe('orderCloudWords', () => {
  it('puts the heaviest word in the centre of the flow', () => {
    const ordered = orderCloudWords([
      { name: 'a', count: 5 },
      { name: 'b', count: 4 },
      { name: 'c', count: 3 },
      { name: 'd', count: 2 },
      { name: 'e', count: 1 },
    ]);

    assert.deepEqual(
      ordered.map((tag) => tag.name),
      ['e', 'c', 'a', 'b', 'd']
    );
    assert.equal(ordered[2].name, 'a');
  });

  it('keeps every word and is deterministic', () => {
    const tags = Array.from({ length: 30 }, (_, index) => ({
      name: `tag-${String(index).padStart(2, '0')}`,
      count: 30 - index,
    }));
    const first = orderCloudWords(tags);
    const second = orderCloudWords(tags);

    assert.equal(first.length, 30);
    assert.deepEqual(
      first.map((tag) => tag.name),
      second.map((tag) => tag.name)
    );
    assert.deepEqual(
      new Set(first.map((tag) => tag.name)),
      new Set(tags.map((tag) => tag.name))
    );
  });

  it('keeps the weight of each ring non-increasing outward', () => {
    const ordered = orderCloudWords([
      { name: 'a', count: 9 },
      { name: 'b', count: 8 },
      { name: 'c', count: 7 },
      { name: 'd', count: 6 },
      { name: 'e', count: 5 },
      { name: 'f', count: 4 },
      { name: 'g', count: 3 },
    ]);
    const centre = Math.floor((ordered.length - 1) / 2);
    const ringPeaks = [];
    ordered.forEach((tag, index) => {
      const ring = Math.abs(index - centre);
      ringPeaks[ring] = Math.max(ringPeaks[ring] || 0, tag.count);
    });
    for (let ring = 1; ring < ringPeaks.length; ring += 1) {
      assert.ok(ringPeaks[ring] <= ringPeaks[ring - 1]);
    }
  });

  it('drops blank and zero-count tags', () => {
    assert.deepEqual(
      orderCloudWords([
        { name: 'ambient', count: 4 },
        { name: '   ', count: 7 },
        { name: 'zero', count: 0 },
      ]).map((tag) => tag.name),
      ['ambient']
    );
    assert.deepEqual(orderCloudWords(null), []);
  });
});

describe('scaleWordCloudSizes', () => {
  const base = { minSize: 24, maxSize: 72, baseCount: 20 };

  it('keeps the designed range up to the base count', () => {
    assert.deepEqual(scaleWordCloudSizes(12, base), { minSize: 24, maxSize: 72 });
    assert.deepEqual(scaleWordCloudSizes(20, base), { minSize: 24, maxSize: 72 });
  });

  it('shrinks the range as the cloud grows', () => {
    const twentyFive = scaleWordCloudSizes(25, base);
    const thirty = scaleWordCloudSizes(30, base);
    assert.ok(thirty.maxSize < twentyFive.maxSize);
    assert.ok(twentyFive.maxSize < base.maxSize);
    assert.ok(thirty.minSize >= 10);
  });
});
