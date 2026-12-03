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

function rgbToHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };

  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / delta + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / delta + 2;
  else h = (rn - gn) / delta + 4;
  return { h: h * 60, s, l };
}

function hslToRgb({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hp < 1) [rp, gp, bp] = [c, x, 0];
  else if (hp < 2) [rp, gp, bp] = [x, c, 0];
  else if (hp < 3) [rp, gp, bp] = [0, c, x];
  else if (hp < 4) [rp, gp, bp] = [0, x, c];
  else if (hp < 5) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  const m = l - c / 2;
  return { r: (rp + m) * 255, g: (gp + m) * 255, b: (bp + m) * 255 };
}

/**
 * One colour per word, heaviest first, in the accent's own hue: the full accent
 * for the first word, only its lightness changing by 70% toward the page
 * background for the last one. Keeping the hue and saturation (instead of
 * blending the RGB channels toward black) is what makes the rare tags read as
 * "faded accent" rather than plain grey. On a light page the accent lightens.
 */
export function buildCloudPalette(accent = '#e8d5a3', background = '#0f0f0f', count = 1) {
  const size = Math.max(0, Math.min(1000, Math.floor(Number(count) || 0)));
  if (size === 0) return [];

  const foreground = parseHexColour(accent) || parseHexColour('#e8d5a3');
  const backdrop = parseHexColour(background) || parseHexColour('#0f0f0f');
  const luminance = (0.299 * backdrop.r + 0.587 * backdrop.g + 0.114 * backdrop.b) / 255;
  const onDark = luminance < 0.5;
  const { h, s, l } = rgbToHsl(foreground);
  const accentHex = `#${toHex(foreground.r)}${toHex(foreground.g)}${toHex(foreground.b)}`;

  return Array.from({ length: size }, (_, index) => {
    if (index === 0) return accentHex;
    const position = index / (size - 1);
    const lightness = onDark ? l * (1 - 0.72 * position) : l + (1 - l) * 0.75 * position;
    const saturation = onDark ? s : s * (1 - 0.45 * position);
    const rgb = hslToRgb({ h, s: saturation, l: lightness });
    return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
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
