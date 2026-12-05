import test from 'node:test';
import assert from 'node:assert/strict';

import { isCacheFreshForRange } from './report-cache.js';

const OCTOBER = { from: 1759276800, to: 1761955199 };
const NOVEMBER = { from: 1761955200, to: 1764547199 };

function cachedReport(range) {
  return { source: 'listenbrainz', monthRange: { ...range, label: 'label' } };
}

test('a cached report is fresh for the range it was built from', () => {
  assert.equal(isCacheFreshForRange(cachedReport(OCTOBER), OCTOBER), true);
});

test('a cached report from another month is stale', () => {
  assert.equal(isCacheFreshForRange(cachedReport(OCTOBER), NOVEMBER), false);
  assert.equal(isCacheFreshForRange(cachedReport(NOVEMBER), OCTOBER), false);
});

test('a cached report without a usable monthRange is stale', () => {
  assert.equal(isCacheFreshForRange(null, OCTOBER), false);
  assert.equal(isCacheFreshForRange({}, OCTOBER), false);
  assert.equal(isCacheFreshForRange({ monthRange: {} }, OCTOBER), false);
  assert.equal(isCacheFreshForRange(cachedReport(OCTOBER), null), false);
  assert.equal(isCacheFreshForRange(cachedReport(OCTOBER), {}), false);
});

test('epoch values as strings still compare numerically', () => {
  const cached = {
    monthRange: { from: String(OCTOBER.from), to: String(OCTOBER.to) },
  };
  assert.equal(isCacheFreshForRange(cached, OCTOBER), true);
});

test('non-numeric range values never count as fresh', () => {
  assert.equal(isCacheFreshForRange({ monthRange: { from: 'October', to: 1 } }, OCTOBER), false);
  assert.equal(isCacheFreshForRange(cachedReport(OCTOBER), { from: 'October', to: 1 }), false);
});
