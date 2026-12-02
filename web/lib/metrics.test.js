import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { percentile, RenderMetrics } from './metrics.js';

describe('percentile', () => {
  it('returns null for an empty list', () => {
    assert.equal(percentile([], 0.95), null);
  });

  it('uses nearest-rank rounding', () => {
    const values = Array.from({ length: 100 }, (_, index) => index + 1);
    assert.equal(percentile(values, 0.95), 95);
    assert.equal(percentile([5], 0.95), 5);
    assert.equal(percentile([10, 1, 7], 0.5), 7);
  });
});

describe('RenderMetrics', () => {
  it('separates successes from failures inside the window', () => {
    const metrics = new RenderMetrics({ windowMs: 1000 });
    const now = 1_000_000;
    metrics.record({ status: 200, durationMs: 100, now: now - 500 });
    metrics.record({ status: 200, durationMs: 300, now: now - 400 });
    metrics.record({ status: 500, durationMs: 900, now: now - 300 });
    metrics.record({ status: 200, durationMs: 200, now: now - 5000 });

    const snapshot = metrics.snapshot(now);
    assert.equal(snapshot.total, 4);
    assert.equal(snapshot.lastHour, 3);
    assert.equal(snapshot.failuresLastHour, 1);
    assert.equal(snapshot.failureRateLastHour, 1 / 3);
    assert.equal(snapshot.p95Ms, 900);
    assert.equal(snapshot.lastRenderAt, new Date(now - 300).toISOString());
  });

  it('keeps the buffer bounded', () => {
    const metrics = new RenderMetrics({ maxSamples: 3 });
    for (let index = 0; index < 10; index += 1) {
      metrics.record({ status: 200, durationMs: index, now: index });
    }
    assert.equal(metrics.samples.length, 3);
    assert.deepEqual(
      metrics.samples.map((sample) => sample.durationMs),
      [7, 8, 9]
    );
  });

  it('reports no data after a reset', () => {
    const metrics = new RenderMetrics();
    metrics.record({ status: 200, durationMs: 5 });
    metrics.reset();
    const snapshot = metrics.snapshot();
    assert.equal(snapshot.total, 0);
    assert.equal(snapshot.p95Ms, null);
    assert.equal(snapshot.lastRenderAt, null);
  });
});
