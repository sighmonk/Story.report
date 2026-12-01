import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { runTtlMs, sweepRuns } from './retention.js';

const HOUR = 60 * 60 * 1000;

function makeRunDir(baseDir, runId, ageMs, now) {
  const dir = path.join(baseDir, runId);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'report.png'), 'png');
  const when = new Date(now - ageMs);
  fs.utimesSync(dir, when, when);
  return dir;
}

describe('runTtlMs', () => {
  it('defaults to 24 hours', () => {
    assert.equal(runTtlMs({}), 24 * HOUR);
    assert.equal(runTtlMs({ REPORT_RUN_TTL_HOURS: 'nope' }), 24 * HOUR);
    assert.equal(runTtlMs({ REPORT_RUN_TTL_HOURS: '-1' }), 24 * HOUR);
  });

  it('reads an explicit number of hours and allows switching the sweep off', () => {
    assert.equal(runTtlMs({ REPORT_RUN_TTL_HOURS: '6' }), 6 * HOUR);
    assert.equal(runTtlMs({ REPORT_RUN_TTL_HOURS: '0.5' }), 0.5 * HOUR);
    assert.equal(runTtlMs({ REPORT_RUN_TTL_HOURS: '0' }), 0);
  });
});

describe('sweepRuns', () => {
  let baseDir;

  before(() => {
    baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-runs-'));
  });

  after(() => {
    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  it('deletes only expired run directories and keeps the current run', async () => {
    const now = Date.now();
    const expired = makeRunDir(baseDir, 'expired-run', 48 * HOUR, now);
    const staleCurrent = makeRunDir(baseDir, 'current-run', 48 * HOUR, now);
    const fresh = makeRunDir(baseDir, 'fresh-run', 1 * HOUR, now);
    fs.writeFileSync(path.join(baseDir, 'stray-file.txt'), 'not a run');

    const removed = await sweepRuns(baseDir, {
      now,
      ttlMs: 24 * HOUR,
      keep: ['current-run'],
    });

    assert.deepEqual(removed, ['expired-run']);
    assert.equal(fs.existsSync(expired), false);
    assert.equal(fs.existsSync(staleCurrent), true);
    assert.equal(fs.existsSync(fresh), true);
    assert.equal(fs.existsSync(path.join(baseDir, 'stray-file.txt')), true);
  });

  it('does nothing when the TTL is zero', async () => {
    const now = Date.now();
    const expired = makeRunDir(baseDir, 'expired-again', 48 * HOUR, now);

    const removed = await sweepRuns(baseDir, { now, ttlMs: 0 });

    assert.deepEqual(removed, []);
    assert.equal(fs.existsSync(expired), true);
  });

  it('returns an empty list for a directory that does not exist', async () => {
    assert.deepEqual(await sweepRuns(path.join(baseDir, 'missing'), { ttlMs: 1000 }), []);
  });
});
