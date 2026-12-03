/**
 * Remembers the last generated look in the browser, keyed by the current report
 * period (the previous full calendar month).
 *
 * Only presentation lives here — never a username or an API key. Everything read
 * back from localStorage is validated, so a hand-edited or corrupted entry can
 * never break the form: invalid fields are dropped and an unreadable entry is
 * cleared.
 */

export const LAYOUT_STORAGE_KEY = 'sr_layout_v1';
export const LAYOUT_VERSION = 1;

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_COLOR_MODES = new Set(['auto', 'light', 'dark']);
const TIME_UNITS = new Set(['auto', 'hours', 'minutes']);

export const LAYOUT_LIMITS = {
  font: 100,
  fontSecondary: 100,
  footer: 200,
  displayName: 60,
  mosaicArtistCountMin: 2,
  mosaicArtistCountMax: 10,
  wordCloudTagCountMin: 1,
  wordCloudTagCountMax: 30,
};

/**
 * `YYYY-MM` of the default period: the previous full calendar month, matching
 * `getDateRange()` in index.js.
 */
export function currentMonthKey(now = new Date()) {
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
}

function isShortString(value, max) {
  return typeof value === 'string' && value.length <= max;
}

function isHexColour(value) {
  return typeof value === 'string' && HEX_COLOUR.test(value);
}

/** Keeps the recognised, valid fields and drops everything else. */
export function validateLayoutConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const config = {};

  if (isShortString(raw.font, LAYOUT_LIMITS.font) && raw.font.trim()) {
    config.font = raw.font.trim();
  }
  if (isShortString(raw.fontSecondary, LAYOUT_LIMITS.fontSecondary)) {
    config.fontSecondary = raw.fontSecondary;
  }
  if (typeof raw.useSecondaryFont === 'boolean') config.useSecondaryFont = raw.useSecondaryFont;
  if (isHexColour(raw.bg)) config.bg = raw.bg.toLowerCase();
  if (isHexColour(raw.accent)) config.accent = raw.accent.toLowerCase();
  if (isShortString(raw.footer, LAYOUT_LIMITS.footer)) config.footer = raw.footer;
  if (isShortString(raw.displayName, LAYOUT_LIMITS.displayName)) {
    config.displayName = raw.displayName;
  }
  if (
    Number.isInteger(raw.mosaicArtistCount) &&
    raw.mosaicArtistCount >= LAYOUT_LIMITS.mosaicArtistCountMin &&
    raw.mosaicArtistCount <= LAYOUT_LIMITS.mosaicArtistCountMax
  ) {
    config.mosaicArtistCount = raw.mosaicArtistCount;
  }
  if (
    Number.isInteger(raw.wordCloudTagCount) &&
    raw.wordCloudTagCount >= LAYOUT_LIMITS.wordCloudTagCountMin &&
    raw.wordCloudTagCount <= LAYOUT_LIMITS.wordCloudTagCountMax
  ) {
    config.wordCloudTagCount = raw.wordCloudTagCount;
  }

  for (const key of [
    'enableMosaic',
    'enableStatistics',
    'enableTopItems',
    'enableWordCloud',
    'wordCloudIncludeTags',
    'enableBusiestDay',
    'enableRhythm',
    'enableWeekday',
    'enableStreak',
    'enableGenreBars',
    'enableConcentration',
  ]) {
    if (typeof raw[key] === 'boolean') config[key] = raw[key];
  }

  if (TEXT_COLOR_MODES.has(raw.textColorMode)) config.textColorMode = raw.textColorMode;
  if (TIME_UNITS.has(raw.timeUnits)) config.timeUnits = raw.timeUnits;

  if (typeof raw.customDateRange === 'boolean') config.customDateRange = raw.customDateRange;
  const from = typeof raw.from === 'string' && (raw.from === '' || ISO_DATE.test(raw.from)) ? raw.from : '';
  const to = typeof raw.to === 'string' && (raw.to === '' || ISO_DATE.test(raw.to)) ? raw.to : '';
  config.from = from;
  config.to = to;

  // A reversed or half-filled range falls back to the default month instead of
  // restoring a form state the API would reject.
  if (config.customDateRange && (!from || !to || from > to)) {
    config.customDateRange = false;
    config.from = '';
    config.to = '';
  }

  // Empty date strings alone are not a look: require at least one real field.
  const meaningful = Object.keys(config).filter((key) => key !== 'from' && key !== 'to');
  return meaningful.length > 0 ? config : null;
}

function removeQuietly(storage) {
  try {
    storage.removeItem(LAYOUT_STORAGE_KEY);
  } catch {
    // storage may be unavailable
  }
}

/**
 * Returns the stored config when it belongs to the current period, otherwise
 * null. A corrupted or unknown entry is removed; a stale (earlier month) entry
 * is kept until the next save overwrites it.
 */
export function readLayout(storage, { now = new Date() } = {}) {
  let raw;
  try {
    raw = storage.getItem(LAYOUT_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    removeQuietly(storage);
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || parsed.version !== LAYOUT_VERSION) {
    removeQuietly(storage);
    return null;
  }
  if (typeof parsed.monthKey !== 'string' || parsed.monthKey !== currentMonthKey(now)) {
    return null;
  }

  const config = validateLayoutConfig(parsed.config);
  if (!config) {
    removeQuietly(storage);
    return null;
  }
  return config;
}

/** Writes the current look under this period's key. Returns false when storage refuses. */
export function saveLayout(storage, config, { now = new Date() } = {}) {
  try {
    const safe = validateLayoutConfig(config) || {};
    storage.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({ version: LAYOUT_VERSION, monthKey: currentMonthKey(now), config: safe })
    );
    return true;
  } catch {
    return false;
  }
}

export function clearLayout(storage) {
  try {
    storage.removeItem(LAYOUT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
