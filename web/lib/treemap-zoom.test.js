import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  TREEMAP_MAX_SCALE,
  TREEMAP_RESET,
  clampOffset,
  clampScale,
  panBy,
  zoomAtPoint,
} from './treemap-zoom.js';

const SIZE = { width: 400, height: 260 };

describe('clampScale', () => {
  it('keeps the zoom between 1x and 4x', () => {
    assert.equal(clampScale(0.4), 1);
    assert.equal(clampScale(2), 2);
    assert.equal(clampScale(9), TREEMAP_MAX_SCALE);
    assert.equal(clampScale('nope'), 1);
  });
});

describe('zoomAtPoint', () => {
  it('zooms around the centre without moving the offset', () => {
    const next = zoomAtPoint(TREEMAP_RESET, { x: 0, y: 0 }, 2, SIZE);
    assert.deepEqual(next, { scale: 2, x: 0, y: 0 });
  });

  it('keeps the point under the pointer still', () => {
    const next = zoomAtPoint(TREEMAP_RESET, { x: 100, y: 50 }, 2, SIZE);
    // At 2x, the point that was 100px right of centre sits 200px from it.
    assert.equal(next.scale, 2);
    assert.equal(next.x, -100);
    assert.equal(next.y, -50);
  });

  it('returns to the origin when zooming back out', () => {
    const zoomed = zoomAtPoint(TREEMAP_RESET, { x: 100, y: 50 }, 2, SIZE);
    assert.deepEqual(zoomAtPoint(zoomed, { x: 100, y: 50 }, 0.5, SIZE), TREEMAP_RESET);
  });

  it('does nothing at the limits', () => {
    const maxed = { scale: TREEMAP_MAX_SCALE, x: 0, y: 0 };
    assert.equal(zoomAtPoint(maxed, { x: 0, y: 0 }, 2, SIZE), maxed);
    assert.equal(zoomAtPoint(TREEMAP_RESET, { x: 0, y: 0 }, 0.5, SIZE), TREEMAP_RESET);
  });
});

describe('clampOffset and panBy', () => {
  it('allows only the overflow at the current scale', () => {
    assert.deepEqual(clampOffset(500, -500, 2, SIZE), { x: 200, y: -130 });
    assert.deepEqual(clampOffset(10, 10, 1, SIZE), { x: 0, y: 0 });
  });

  it('pans within the bounds and stops at the edge', () => {
    const start = { scale: 2, x: 0, y: 0 };
    assert.deepEqual(panBy(start, 30, -20, SIZE), { scale: 2, x: 30, y: -20 });
    assert.deepEqual(panBy(start, 400, 400, SIZE), { scale: 2, x: 200, y: 130 });
  });
});
