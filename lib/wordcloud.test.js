import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_WORDCLOUD_TAG_COUNT,
  normalizeWordCloudTagCount,
  scaleWordCloudSizes,
} from './wordcloud.js';

describe('normalizeWordCloudTagCount', () => {
  it('defaults to 30 words', () => {
    assert.equal(DEFAULT_WORDCLOUD_TAG_COUNT, 30);
    assert.equal(normalizeWordCloudTagCount(undefined), 30);
    assert.equal(normalizeWordCloudTagCount(''), 30);
  });

  it('accepts every value in 1…50', () => {
    assert.equal(normalizeWordCloudTagCount('1'), 1);
    assert.equal(normalizeWordCloudTagCount('50'), 50);
    assert.equal(normalizeWordCloudTagCount(12), 12);
  });

  it('ignores out-of-range and malformed values', () => {
    assert.equal(normalizeWordCloudTagCount('0'), 30);
    assert.equal(normalizeWordCloudTagCount('51'), 30);
    assert.equal(normalizeWordCloudTagCount('-5'), 30);
    assert.equal(normalizeWordCloudTagCount('many'), 30);
    assert.equal(normalizeWordCloudTagCount('12.5'), 30);
    assert.equal(normalizeWordCloudTagCount(12.5), 30);
  });
});

describe('scaleWordCloudSizes', () => {
  const base = { minSize: 24, maxSize: 72, baseCount: 20 };

  it('keeps the designed range up to the base count', () => {
    assert.deepEqual(scaleWordCloudSizes(12, base), { minSize: 24, maxSize: 72 });
    assert.deepEqual(scaleWordCloudSizes(20, base), { minSize: 24, maxSize: 72 });
  });

  it('shrinks the range as the cloud grows', () => {
    const thirty = scaleWordCloudSizes(30, base);
    const fifty = scaleWordCloudSizes(50, base);
    assert.ok(thirty.maxSize < base.maxSize);
    assert.ok(fifty.maxSize < thirty.maxSize);
    assert.ok(fifty.minSize >= 10);
  });
});
