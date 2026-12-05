import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createUsageCache } from './usage-cache.js';

describe('createUsageCache', () => {
  it('reuses a value inside the TTL and reloads after it expires', async () => {
    let clock = 1_000;
    let loads = 0;
    const read = createUsageCache({ ttlMs: 15_000, now: () => clock });
    const load = async () => {
      loads += 1;
      return { runs: loads };
    };

    assert.deepEqual(await read(load), { runs: 1 });
    clock += 14_999;
    assert.deepEqual(await read(load), { runs: 1 });
    assert.equal(loads, 1);

    clock += 1;
    assert.deepEqual(await read(load), { runs: 2 });
    assert.equal(loads, 2);
  });

  it('shares one load between concurrent misses', async () => {
    let loads = 0;
    let release;
    const read = createUsageCache({ ttlMs: 15_000, now: () => 0 });
    const load = () => {
      loads += 1;
      return new Promise((resolve) => {
        release = () => resolve('value');
      });
    };

    const first = read(load);
    const second = read(load);
    release();

    assert.equal(await first, 'value');
    assert.equal(await second, 'value');
    assert.equal(loads, 1);
  });

  it('does not cache a failed load', async () => {
    let attempts = 0;
    const read = createUsageCache({ ttlMs: 15_000, now: () => 0 });
    const load = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('boom');
      return 'ok';
    };

    await assert.rejects(read(load), /boom/);
    assert.equal(await read(load), 'ok');
    assert.equal(attempts, 2);
  });
});
