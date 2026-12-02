import fs from 'fs';
import path from 'path';

import { removeRunDir } from './retention.js';

// TTL sweeping (retention.js) reclaims space eventually; this guard keeps the
// instance inside a hard budget when many visitors render in a short window.
// Eviction order is oldest first by mtime and the caller's own run is never
// removed, so an in-flight render keeps its output.

const DEFAULT_MAX_RUNS = 200;
const DEFAULT_MAX_DISK_MB = 2048;

function nonNegativeNumber(value, fallback) {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function diskBudgetConfig(env = process.env) {
  return {
    maxRuns: Math.max(0, Math.floor(nonNegativeNumber(env?.REPORT_MAX_RUNS, DEFAULT_MAX_RUNS))),
    maxBytes: Math.max(0, Math.floor(nonNegativeNumber(env?.REPORT_MAX_DISK_MB, DEFAULT_MAX_DISK_MB) * 1024 * 1024)),
  };
}

// Recursive size so a run's downloaded artwork counts against the budget too.
async function directoryBytes(dir) {
  let total = 0;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += await directoryBytes(full);
    } else {
      try {
        total += (await fs.promises.stat(full)).size;
      } catch {
        // A file removed during the walk contributes nothing.
      }
    }
  }
  return total;
}

export async function measureRuns(baseDir) {
  let entries = [];
  try {
    entries = await fs.promises.readdir(baseDir, { withFileTypes: true });
  } catch {
    return { runs: [], totalBytes: 0 };
  }

  const runs = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(baseDir, entry.name);
    let stats;
    try {
      stats = await fs.promises.stat(dir);
    } catch {
      continue;
    }
    runs.push({ id: entry.name, dir, mtimeMs: stats.mtimeMs, bytes: await directoryBytes(dir) });
  }

  const totalBytes = runs.reduce((sum, run) => sum + run.bytes, 0);
  return { runs, totalBytes };
}

function overBudget({ runs, totalBytes }, { maxRuns, maxBytes }) {
  return (maxRuns > 0 && runs.length > maxRuns) || (maxBytes > 0 && totalBytes > maxBytes);
}

/**
 * Evicts the oldest runs until `baseDir` is inside the budget again.
 *
 * @returns {{ok: boolean, evicted: string[], runs: number, bytes: number, reason?: string}}
 *   `ok: false` means even after eviction the budget cannot be met (for example
 *   the caller's own run alone exceeds it) and the request should answer 503.
 */
export async function enforceDiskBudget({ baseDir, keep, env = process.env } = {}) {
  const config = diskBudgetConfig(env);
  if (config.maxRuns === 0 && config.maxBytes === 0) {
    return { ok: true, evicted: [], runs: 0, bytes: 0 };
  }

  const keepIds = new Set(Array.isArray(keep) ? keep : [keep].filter(Boolean));
  let measured = await measureRuns(baseDir);
  const evicted = [];

  const candidates = measured.runs
    .filter((run) => !keepIds.has(run.id))
    .sort((left, right) => left.mtimeMs - right.mtimeMs);

  for (const run of candidates) {
    if (!overBudget(measured, config)) break;
    if (await removeRunDir(run.dir)) {
      evicted.push(run.id);
      measured = {
        runs: measured.runs.filter((entry) => entry.id !== run.id),
        totalBytes: measured.totalBytes - run.bytes,
      };
    }
  }

  const ok = !overBudget(measured, config);
  return {
    ok,
    evicted,
    runs: measured.runs.length,
    bytes: measured.totalBytes,
    reason: ok
      ? undefined
      : `The server storage budget (${config.maxRuns} runs / ${Math.round(
          config.maxBytes / (1024 * 1024)
        )} MB) is full. Please try again later.`,
  };
}
