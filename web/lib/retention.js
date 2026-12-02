import fs from 'fs';
import path from 'path';

// Run directories are per-visitor and disposable: once the PNG has been shown,
// keeping the directory forever only fills the disk. The sweep deletes run
// directories older than REPORT_RUN_TTL_HOURS (default 24, 0 disables it) based
// on the directory mtime, and is throttled so it cannot run on every request.

const DEFAULT_TTL_HOURS = 24;
const SWEEP_INTERVAL_MS = 10 * 60 * 1000;

// A run directory that cannot be removed now is retried by the next sweep, so
// failures are reported rather than thrown. Shared with the disk budget so both
// sweepers delete through the same path.
export async function removeRunDir(dir) {
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export function runTtlMs(env = process.env) {
  const parsed = Number.parseFloat(env.REPORT_RUN_TTL_HOURS ?? '');
  const hours = Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_TTL_HOURS;
  return hours * 60 * 60 * 1000;
}

// Deletes expired run directories under `baseDir` (generated/runs). `keep` lists
// the run ids that must survive the sweep - at least the caller's current run.
export async function sweepRuns(baseDir, options = {}) {
  const { now = Date.now(), ttlMs = runTtlMs(), keep } = options;
  if (!(ttlMs > 0)) return [];

  const keepIds = new Set(Array.isArray(keep) ? keep : [keep].filter(Boolean));

  let entries;
  try {
    entries = await fs.promises.readdir(baseDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const removed = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || keepIds.has(entry.name)) continue;

    const dir = path.join(baseDir, entry.name);
    let stats;
    try {
      stats = await fs.promises.stat(dir);
    } catch {
      continue;
    }
    if (now - stats.mtimeMs <= ttlMs) continue;

    if (await removeRunDir(dir)) removed.push(entry.name);
  }

  return removed;
}

let lastSweepAt = 0;

// Throttled entry point used by the API routes. It never throws: retention is
// housekeeping and must not break a render.
export async function maybeSweepRuns({ baseDir, keep, now = Date.now() } = {}) {
  if (now - lastSweepAt < SWEEP_INTERVAL_MS) return [];
  lastSweepAt = now;
  try {
    return await sweepRuns(baseDir, { now, keep });
  } catch {
    return [];
  }
}

export { SWEEP_INTERVAL_MS };
