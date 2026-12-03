import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Server-side aggregate cache for `/api/stats`.
 *
 * Entries hold the computed view models only — never a username, API key or
 * listen array — and are keyed by a hash of source + account + range. The
 * per-browser copy under `generated/runs/<runId>/stats/` is written by the
 * route; this module owns the shared `generated/stats/` directory.
 */

export const STATS_CACHE_VERSION = 1;
export const DEFAULT_STATS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_STATS_CACHE_MAX_FILES = 500;

export function statsCacheKey({ source, username, from, to }) {
  return crypto
    .createHash('sha256')
    .update(
      [
        `v${STATS_CACHE_VERSION}`,
        String(source || ''),
        String(username || '').trim().toLowerCase(),
        String(from || ''),
        String(to || ''),
      ].join('\n')
    )
    .digest('hex');
}

export function statsCachePath(root, key) {
  if (!/^[0-9a-f]{64}$/.test(String(key || ''))) return null;
  return path.join(root, `${key}.json`);
}

export function readStatsCache(root, key, { ttlMs = DEFAULT_STATS_CACHE_TTL_MS, now = Date.now() } = {}) {
  const file = statsCachePath(root, key);
  if (!file) return null;
  try {
    const stat = fs.statSync(file);
    if (now - stat.mtimeMs > ttlMs) {
      fs.rmSync(file, { force: true });
      return null;
    }
    const entry = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!entry || entry.version !== STATS_CACHE_VERSION || entry.key !== key) return null;
    return entry;
  } catch {
    return null;
  }
}

export function writeStatsCache(root, key, entry) {
  const file = statsCachePath(root, key);
  if (!file) throw new Error('Invalid stats cache key.');
  fs.mkdirSync(root, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...entry, version: STATS_CACHE_VERSION, key }));
  fs.renameSync(tmp, file);
  return file;
}

/**
 * Deletes expired entries, then the oldest files above `maxFiles`. Returns the
 * number removed; a missing directory is not an error.
 */
export function sweepStatsCache(
  root,
  { ttlMs = DEFAULT_STATS_CACHE_TTL_MS, maxFiles = DEFAULT_STATS_CACHE_MAX_FILES, now = Date.now() } = {}
) {
  let names;
  try {
    names = fs.readdirSync(root).filter((name) => /^[0-9a-f]{64}\.json$/.test(name));
  } catch {
    return 0;
  }

  let removed = 0;
  const fresh = [];
  for (const name of names) {
    const file = path.join(root, name);
    try {
      const stat = fs.statSync(file);
      if (now - stat.mtimeMs > ttlMs) {
        fs.rmSync(file, { force: true });
        removed += 1;
      } else {
        fresh.push({ file, mtimeMs: stat.mtimeMs });
      }
    } catch {
      // a concurrently removed file is already gone
    }
  }

  if (fresh.length > maxFiles) {
    fresh.sort((left, right) => left.mtimeMs - right.mtimeMs);
    for (const { file } of fresh.slice(0, fresh.length - maxFiles)) {
      fs.rmSync(file, { force: true });
      removed += 1;
    }
  }

  return removed;
}
