import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';

import { STATS_CACHE_VERSION } from './stats-cache.js';
import { storage } from './storage.js';

const RUN_ID = 'ffffffffffffffffffffffffffffffff';
const FROM = '2026-01-01';
const TO = '2026-11-30';

function writeRaw(entry) {
  const file = storage.statsFilePath(RUN_ID, FROM, TO);
  fs.mkdirSync(storage.statsDir(RUN_ID), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(entry, null, 2)}\n`);
  return file;
}

function clean() {
  fs.rmSync(storage.runDir(RUN_ID), { recursive: true, force: true });
}

describe('storage.readStats', () => {
  it('stamps the current version and reads the entry back', () => {
    try {
      const file = storage.writeStats(RUN_ID, FROM, TO, {
        from: FROM,
        to: TO,
        stats: { tags: [{ name: 'pop', count: 2294 }] },
      });
      const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
      assert.equal(raw.version, STATS_CACHE_VERSION);

      const entry = storage.readStats(RUN_ID, FROM, TO);
      assert.equal(entry.version, STATS_CACHE_VERSION);
      assert.deepEqual(entry.stats, { tags: [{ name: 'pop', count: 2294 }] });
    } finally {
      clean();
    }
  });

  it('rejects the entry left by an older build', () => {
    try {
      writeRaw({
        version: 1,
        from: FROM,
        to: TO,
        stats: { tags: [{ name: 'pop', count: 2294 }] },
      });
      assert.equal(storage.readStats(RUN_ID, FROM, TO), null);
    } finally {
      clean();
    }
  });

  it('replaces a stale version when the entry is written again', () => {
    try {
      writeRaw({ version: 1, from: FROM, to: TO, stats: {} });
      storage.writeStats(RUN_ID, FROM, TO, { from: FROM, to: TO, stats: {} });
      assert.equal(storage.readStats(RUN_ID, FROM, TO)?.version, STATS_CACHE_VERSION);
    } finally {
      clean();
    }
  });

  it('rejects a missing version and unreadable JSON', () => {
    try {
      writeRaw({ from: FROM, to: TO, stats: {} });
      assert.equal(storage.readStats(RUN_ID, FROM, TO), null);

      fs.writeFileSync(storage.statsFilePath(RUN_ID, FROM, TO), '{');
      assert.equal(storage.readStats(RUN_ID, FROM, TO), null);
    } finally {
      clean();
    }
  });

  it('returns null for an invalid range or a missing file', () => {
    try {
      assert.equal(storage.readStats(RUN_ID, 'not-a-date', TO), null);
      assert.equal(storage.readStats(RUN_ID, FROM, TO), null);
    } finally {
      clean();
    }
  });
});
