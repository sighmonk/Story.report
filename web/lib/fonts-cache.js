/**
 * In-memory list of the font faces Typst can render on this machine.
 *
 * `/api/fonts` fills it (`typst fonts` spawns a process, so it is cached) and
 * `/api/fetch-fonts` clears it after a successful download: the next listing
 * then reflects the new fonts without requiring `ALLOW_FONT_REFRESH` or a
 * restart. Both routes share this module because a cache kept inside one route
 * cannot be invalidated from the other.
 */

export const FONT_CACHE_TTL_MS = 10 * 60 * 1000;

let cached = null;
let cachedAt = 0;

/** The cached listing while it is younger than the TTL, otherwise null. */
export function readFontCache(now = Date.now()) {
  return cached && now - cachedAt < FONT_CACHE_TTL_MS ? cached : null;
}

export function writeFontCache(value, now = Date.now()) {
  cached = value;
  cachedAt = now;
}

export function clearFontCache() {
  cached = null;
  cachedAt = 0;
}
