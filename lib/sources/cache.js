import fs from 'fs';
import path from 'path';

/**
 * Small best-effort JSON cache stored next to the run output.
 *
 * The cache only ever holds public metadata (artist artwork, MusicBrainz tags),
 * never credentials, and a failed read or write must not break a render.
 */
export function createDiskCache(cacheDir, fileName, { ttlMs = 0 } = {}) {
  const filePath = path.join(cacheDir, fileName);
  let entries = null;

  function load() {
    if (entries) return entries;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      entries = parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      entries = {};
    }
    return entries;
  }

  function persist() {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(filePath, `${JSON.stringify(entries, null, 2)}\n`);
    } catch {
      // A cache that cannot be written only costs extra requests.
    }
  }

  return {
    get(key) {
      const entry = load()[key];
      if (!entry || typeof entry !== 'object') return null;
      if (ttlMs && Date.now() - (entry.fetchedAt || 0) > ttlMs) return null;
      return entry;
    },
    set(key, value) {
      load()[key] = { ...value, fetchedAt: Date.now() };
      persist();
    },
  };
}
