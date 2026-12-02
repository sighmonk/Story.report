import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { diskBudgetConfig, enforceDiskBudget, measureRuns } from './disk-budget.js';

const KB = 1024;
const MB = 1024 * KB;

function makeRun(baseDir, runId, sizeBytes, ageMs, now) {
  const dir = path.join(baseDir, runId);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'report.png'), Buffer.alloc(sizeBytes, 1));
  const when = new Date(now - ageMs);
  fs.utimesSync(dir, when, when);
  return dir;
}

describe('diskBudgetConfig', () => {
  it('defaults to 200 runs and 2 GB', () => {
    assert.deepEqual(diskBudgetConfig({}), { maxRuns: 200, maxBytes: 2048 * MB });
  });

  it('reads overrides and treats zero as unlimited', () => {
    assert.deepEqual(
      diskBudgetConfig({ REPORT_MAX_RUNS: '5', REPORT_MAX_DISK_MB: '10' }),
      { maxRuns: 5, maxBytes: 10 * MB }
    );
    assert.deepEqual(diskBudgetConfig({ REPORT_MAX_RUNS: '0', REPORT_MAX_DISK_MB: '0' }), {
      maxRuns: 0,
      maxBytes: 0,
    });
  });
});

describe('measureRuns', () => {
  let baseDir;
  const now = Date.now();

  before(() => {
    baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-budget-'));
    makeRun(baseDir, 'run-a', 2 * KB, 3_000, now);
    makeRun(baseDir, 'run-b', 3 * KB, 2_000, now);
    fs.writeFileSync(path.join(baseDir, 'stray.txt'), 'ignore me');
  });

  after(() => {
    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  it('counts every file inside a run and ignores stray files', async () => {
    const { runs, totalBytes } = await measureRuns(baseDir);
    assert.equal(runs.length, 2);
    assert.equal(totalBytes, 5 * KB);
    assert.deepEqual(
      runs.map((run) => run.id).sort(),
      ['run-a', 'run-b']
    );
  });

  it('returns an empty measurement for a missing directory', async () => {
    assert.deepEqual(await measureRuns(path.join(baseDir, 'missing')), {
      runs: [],
      totalBytes: 0,
    });
  });
});

describe('enforceDiskBudget', () => {
  let baseDir;
  let now;

  before(() => {
    baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-budget-'));
    now = Date.now();
  });

  after(() => {
    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  it('does nothing when both limits are unlimited', async () => {
    makeRun(baseDir, 'unlimited', KB, 0, now);
    const result = await enforceDiskBudget({
      baseDir,
      keep: 'unlimited',
      env: { REPORT_MAX_RUNS: '0', REPORT_MAX_DISK_MB: '0' },
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.evicted, []);
  });

  it('evicts the oldest runs until the count fits and keeps the caller', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-budget-'));
    makeRun(dir, 'oldest', KB, 3 * 60_000, now);
    makeRun(dir, 'middle', KB, 2 * 60_000, now);
    makeRun(dir, 'current', KB, 1 * 60_000, now);

    const result = await enforceDiskBudget({
      baseDir: dir,
      keep: 'current',
      env: { REPORT_MAX_RUNS: '2', REPORT_MAX_DISK_MB: '0' },
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.evicted, ['oldest']);
    assert.equal(fs.existsSync(path.join(dir, 'oldest')), false);
    assert.equal(fs.existsSync(path.join(dir, 'current')), true);
    assert.equal(fs.existsSync(path.join(dir, 'middle')), true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('evicts by size too', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-budget-'));
    makeRun(dir, 'big-old', 8 * KB, 2 * 60_000, now);
    makeRun(dir, 'small-new', 1 * KB, 1 * 60_000, now);

    const result = await enforceDiskBudget({
      baseDir: dir,
      keep: 'small-new',
      env: { REPORT_MAX_RUNS: '0', REPORT_MAX_DISK_MB: '0.005' },
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.evicted, ['big-old']);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('refuses when the caller run alone exceeds the budget', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-budget-'));
    makeRun(dir, 'current', 16 * KB, 0, now);

    const result = await enforceDiskBudget({
      baseDir: dir,
      keep: 'current',
      env: { REPORT_MAX_RUNS: '0', REPORT_MAX_DISK_MB: '0.005' },
    });

    assert.equal(result.ok, false);
    assert.match(result.reason, /storage budget/);
    assert.equal(fs.existsSync(path.join(dir, 'current')), true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
