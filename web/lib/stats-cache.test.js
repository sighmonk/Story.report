import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  STATS_CACHE_VERSION,
  readStatsCache,
  statsCacheKey,
  statsCachePath,
  sweepStatsCache,
  writeStatsCache,
} from './stats-cache.js';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'story-stats-cache-'));
}

describe('stats cache', () => {
  it('keys the same account and range, ignoring username case', () => {
    const base = { source: 'listenbrainz', username: 'Listener', from: '2026-11-01', to: '2026-11-30' };
    assert.equal(statsCacheKey(base), statsCacheKey({ ...base, username: 'listener' }));
    assert.notEqual(statsCacheKey(base), statsCacheKey({ ...base, from: '2026-10-01' }));
    assert.notEqual(statsCacheKey(base), statsCacheKey({ ...base, source: 'lastfm' }));
    assert.match(statsCacheKey(base), /^[0-9a-f]{64}$/);
  });

  it('writes and reads an entry and stamps the version', () => {
    const root = tempRoot();
    const key = statsCacheKey({
      source: 'listenbrainz',
      username: 'listener',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    writeStatsCache(root, key, { from: '2026-11-01', to: '2026-11-30', stats: { hasData: true } });
    const entry = readStatsCache(root, key);
    assert.equal(entry.version, STATS_CACHE_VERSION);
    assert.equal(entry.stats.hasData, true);
    assert.equal(statsCachePath(root, key), path.join(root, `${key}.json`));
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('ignores invalid keys and expired entries', () => {
    const root = tempRoot();
    assert.equal(statsCachePath(root, '../escape'), null);
    assert.equal(readStatsCache(root, 'not-a-key'), null);

    const key = statsCacheKey({
      source: 'listenbrainz',
      username: 'listener',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    writeStatsCache(root, key, { stats: {} });
    const old = Date.now() - 10_000;
    fs.utimesSync(statsCachePath(root, key), old / 1000, old / 1000);
    assert.equal(readStatsCache(root, key, { ttlMs: 1000, now: Date.now() }), null);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('sweeps expired files and the oldest files above the cap', () => {
    const root = tempRoot();
    const make = (seed, ageMs = 0) => {
      const key = statsCacheKey({
        source: 'listenbrainz',
        username: seed,
        from: '2026-11-01',
        to: '2026-11-30',
      });
      writeStatsCache(root, key, { stats: { seed } });
      if (ageMs) {
        const stamp = (Date.now() - ageMs) / 1000;
        fs.utimesSync(statsCachePath(root, key), stamp, stamp);
      }
    };
    make('old', 20_000);
    make('a', 3000);
    make('b', 2000);
    make('c', 1000);

    const removed = sweepStatsCache(root, { ttlMs: 10_000, maxFiles: 2 });
    assert.equal(removed, 2);
    const left = fs.readdirSync(root).filter((name) => name.endsWith('.json'));
    assert.equal(left.length, 2);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
