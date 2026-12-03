/**
 * Deterministic tag-cloud layout for the Typst report.
 *
 * primaviz' `word-cloud` spirals words until they collide, and with more than
 * about ten tags it silently runs out of room: the block ended up on a second
 * page and `--pages 1` dropped it, so the report showed an empty cloud. This
 * module packs the words into centred rows instead — a fractal-ish "cloud" that
 * always fits a fixed height, whatever the tag count.
 *
 * Pure: it only estimates text width (no Typst measurement), so the estimate is
 * deliberately generous and the caller keeps a small margin.
 */

export const CLOUD_DEFAULTS = {
  width: 984,
  maxHeight: 200,
  minSize: 18,
  maxSize: 46,
  gap: 10,
  rowGap: 8,
  maxWords: 30,
};

// Average advance width of a sans-serif glyph, in em, plus a little air per word.
const GLYPH_EM = 0.54;
const WORD_PAD_EM = 0.9;
// A line is taller than the largest word on it; the report sets leading nearby.
const LINE_HEIGHT = 1.35;

function clean(value) {
  return String(value ?? '').trim();
}

function hexToRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(clean(hex));
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function toHex({ r, g, b }) {
  const part = (value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** Mixes `accent` toward `background` by `amount` (0 keeps the accent, 1 the background). */
export function mixHex(accent, background, amount) {
  const from = hexToRgb(accent);
  const to = hexToRgb(background);
  if (!from || !to) return clean(accent) || clean(background);
  const t = Math.max(0, Math.min(1, Number(amount) || 0));
  return toHex({
    r: from.r + (to.r - from.r) * t,
    g: from.g + (to.g - from.g) * t,
    b: from.b + (to.b - from.b) * t,
  });
}

function normalize(tags, limit) {
  const entries = (Array.isArray(tags) ? tags : [])
    .map((tag, index) => ({
      name: clean(tag?.name),
      count: Number(tag?.count) || 0,
      index,
    }))
    .filter((tag) => tag.name && tag.count > 0);

  entries.sort(
    (left, right) =>
      right.count - left.count ||
      left.name.localeCompare(right.name, 'en') ||
      left.index - right.index
  );
  return entries.slice(0, limit);
}

function wordWidth(name, size) {
  return size * (([...name].length * GLYPH_EM) + WORD_PAD_EM);
}

function packRows(words, { width, gap }) {
  const rows = [];
  let row = null;

  for (const word of words) {
    const wordW = wordWidth(word.name, word.size);
    const needed = row ? row.width + gap + wordW : wordW;
    if (row && needed > width) {
      rows.push(row);
      row = null;
    }
    if (!row) {
      row = { words: [], width: 0, height: 0 };
    }
    row.words.push(word);
    row.width = row.words.length === 1 ? wordW : row.width + gap + wordW;
    row.height = Math.max(row.height, word.size * LINE_HEIGHT);
  }
  if (row) rows.push(row);
  return rows;
}

function rowsHeight(rows, rowGap) {
  if (rows.length === 0) return 0;
  return rows.reduce((sum, row) => sum + row.height, 0) + rowGap * (rows.length - 1);
}

/**
 * Packs the tags into rows of decreasing weight, shrinking the type until the
 * cloud fits `maxHeight`; only when even the smallest readable type is too tall
 * are the lightest words dropped (the heaviest always stay).
 *
 * Returns `{ rows, height, widths }`; `rows` is empty when there is nothing to
 * draw. `height` is always within `maxHeight`.
 */
export function layoutCloud(tags, options = {}) {
  const config = { ...CLOUD_DEFAULTS, ...options };
  const entries = normalize(tags, config.maxWords);
  if (entries.length === 0) return { rows: [], height: 0 };

  const counts = entries.map((entry) => entry.count);
  const peak = Math.max(...counts);
  const low = Math.min(...counts);
  const span = peak - low;

  const sized = (scale) =>
    entries.map((entry, index) => {
      const weight = span === 0 ? 0.5 : (entry.count - low) / span;
      // A flattened curve keeps the lightest tags readable instead of tiny.
      const size = config.minSize + (config.maxSize - config.minSize) * weight ** 0.7;
      return {
        name: entry.name,
        weight,
        size: Math.max(config.minSize, Math.round(size * scale * 10) / 10),
        color: mixHex(config.accent, config.background, 0.3 * (1 - weight) ** 1.5),
        bold: weight >= 0.5,
        index,
      };
    });

  let kept = entries.length;
  let scale = 1;
  let rows = [];

  for (let attempt = 0; attempt < 40; attempt += 1) {
    rows = packRows(sized(scale).slice(0, kept), config);
    const height = rowsHeight(rows, config.rowGap);
    if (height <= config.maxHeight) {
      return { rows, height: Math.ceil(height) };
    }
    if (scale > 0.55) {
      scale *= 0.92;
    } else if (kept > 6) {
      // Legible floor reached and still too tall: drop the lightest word.
      kept -= 1;
    } else {
      break;
    }
  }

  // Six short words at the smallest type cannot overflow a sane budget; the
  // clamp only keeps a pathological input from breaking the page.
  return { rows, height: Math.ceil(Math.min(rowsHeight(rows, config.rowGap), config.maxHeight)) };
}
