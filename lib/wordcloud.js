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

function srgbToLinear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel) {
  const c = channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
  return c * 255;
}

function rgbToOklab({ r, g, b }) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

function oklabToRgb({ L, a, b }) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

/**
 * One colour per word, heaviest first, computed in OKLCH: the first word is the
 * exact accent; each step lowers the perceptual lightness and damps the chroma
 * toward the background, so the rare words are a dark, slightly warm neutral
 * instead of a saturated yellow (HSL) or a flat grey. On a light page the
 * accent lightens and desaturates the same way.
 */
export function buildCloudPalette(accent = '#e8d5a3', background = '#0f0f0f', count = 1) {
  const size = Math.max(0, Math.min(1000, Math.floor(Number(count) || 0)));
  if (size === 0) return [];

  const foreground = parseHexColour(accent) || parseHexColour('#e8d5a3');
  const backdrop = parseHexColour(background) || parseHexColour('#0f0f0f');
  const luminance = (0.299 * backdrop.r + 0.587 * backdrop.g + 0.114 * backdrop.b) / 255;
  const onDark = luminance < 0.5;
  const lab = rgbToOklab(foreground);
  const chroma = Math.hypot(lab.a, lab.b);
  const hue = Math.atan2(lab.b, lab.a);
  const accentHex = `#${toHex(foreground.r)}${toHex(foreground.g)}${toHex(foreground.b)}`;

  return Array.from({ length: size }, (_, index) => {
    if (index === 0) return accentHex;
    const position = index / (size - 1);
    const lightness = onDark
      ? lab.L * (1 - 0.65 * position)
      : lab.L + (1 - lab.L) * 0.75 * position;
    const fadedChroma = chroma * (1 - 0.78 * position);
    const rgb = oklabToRgb({
      L: lightness,
      a: fadedChroma * Math.cos(hue),
      b: fadedChroma * Math.sin(hue),
    });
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
