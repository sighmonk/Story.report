/**
 * Tag cloud limits.
 *
 * `REPORT_WORDCLOUD_TAG_COUNT` (and the sidebar slider) pick how many words
 * primaviz' `word-cloud` draws in the Typst report.
 */

export const DEFAULT_WORDCLOUD_TAG_COUNT = 30;
export const MIN_WORDCLOUD_TAG_COUNT = 1;
export const MAX_WORDCLOUD_TAG_COUNT = 30;

/** An integer inside 1…30, otherwise the fallback (invalid input is ignored). */
export function normalizeWordCloudTagCount(value, { fallback = DEFAULT_WORDCLOUD_TAG_COUNT } = {}) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= MIN_WORDCLOUD_TAG_COUNT && value <= MAX_WORDCLOUD_TAG_COUNT
      ? value
      : fallback;
  }
  if (typeof value !== 'string' || !/^\s*\d+\s*$/.test(value)) return fallback;
  const count = Number.parseInt(value.trim(), 10);
  return count >= MIN_WORDCLOUD_TAG_COUNT && count <= MAX_WORDCLOUD_TAG_COUNT ? count : fallback;
}

function parseHexColour(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim());
  if (!match) return null;
  const hex = match[1];
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

function toHex(channel) {
  return Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0');
}

/**
 * One colour per word, heaviest first: the full accent for the first word,
 * blended 70% toward the page background for the last one. On a dark page the
 * accent darkens, on a light one it fades toward white — the same palette the
 * first version of the report used, so rare tags visibly recede.
 */
export function buildCloudPalette(accent = '#e8d5a3', background = '#0f0f0f', count = 1) {
  const size = Math.max(0, Math.min(1000, Math.floor(Number(count) || 0)));
  if (size === 0) return [];

  const foreground = parseHexColour(accent) || parseHexColour('#e8d5a3');
  const backdrop = parseHexColour(background) || parseHexColour('#0f0f0f');
  const luminance = (0.299 * backdrop.r + 0.587 * backdrop.g + 0.114 * backdrop.b) / 255;
  const onDark = luminance < 0.5;

  return Array.from({ length: size }, (_, index) => {
    const position = size === 1 ? 1 : index / (size - 1);
    const blend = 1 - 0.7 * position;
    const channel = (value) =>
      onDark ? value * blend : value * blend + 255 * (1 - blend);
    return `#${toHex(channel(foreground.r))}${toHex(channel(foreground.g))}${toHex(channel(foreground.b))}`;
  });
}

/**
 * Merges the genre ranking with the optional non-genre tags, heaviest first.
 * A name that appears in both lists (a genre tag) keeps the genre spelling and
 * its combined weight.
 */
export function mergeCloudTags(genres, tags, limit = 60) {
  const byName = new Map();

  const add = (entries, kind) => {
    for (const entry of Array.isArray(entries) ? entries : []) {
      const name = String(entry?.name || '').trim();
      const count = Number(entry?.count) || 0;
      if (!name || count <= 0) continue;
      const key = name.toLowerCase();
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, { name, count, kind });
      } else {
        existing.count += count;
        if (kind === 'genre') {
          existing.kind = 'genre';
          existing.name = name;
        }
      }
    }
  };

  add(genres, 'genre');
  add(tags, 'tag');

  return [...byName.values()]
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, 'en'))
    .slice(0, Math.max(0, limit))
    .map(({ name, count }) => ({ name, count }));
}
