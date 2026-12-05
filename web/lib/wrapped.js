/**
 * Year resolution for the yearly wrapped deck.
 *
 * The URL (`/wrapped?year=2026`) is the single source of truth: the server page
 * and the client component resolve the same helper, so the slides the page
 * renders always belong to the selected year.
 */

export const EARLIEST_YEAR = 2005;

/** The year a visitor most likely wants: the current one (until 31 December). */
export function defaultWrappedYear(now = new Date()) {
  return now.getFullYear();
}

/** A selectable year, or null for anything outside 2005…the current year. */
export function resolveYear(value, currentYear = defaultWrappedYear()) {
  const year = Number.parseInt(value, 10);
  if (!Number.isInteger(year) || year < EARLIEST_YEAR || year > currentYear) return null;
  return year;
}

/** Every year the select offers, newest first. */
export function yearOptions(currentYear = defaultWrappedYear()) {
  const years = [];
  for (let year = currentYear; year >= EARLIEST_YEAR; year -= 1) years.push(year);
  return years;
}

/** The canonical URL of one year's deck. */
export function wrappedYearHref(year) {
  return `/wrapped?year=${year}`;
}

/**
 * Accent of the wrapped deck, remembered per browser.
 *
 * Mirrors `config.colors.wrappedAccent`: the deck renders this gold when the form
 * sends no accent, so the form starts from the same value and a visitor who
 * never touches it gets exactly the server default.
 */
export const WRAPPED_ACCENT_ENTRY = 'sr_wrapped_accent_v1';
export const WRAPPED_DEFAULT_ACCENT = '#f2b544';

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** A valid stored accent, or the deck default. Never throws. */
export function readWrappedAccent(storage) {
  try {
    const value = storage?.getItem?.(WRAPPED_ACCENT_ENTRY);
    return HEX_COLOUR.test(value || '') ? value.toLowerCase() : WRAPPED_DEFAULT_ACCENT;
  } catch {
    return WRAPPED_DEFAULT_ACCENT;
  }
}

/** Stores a valid accent; returns false (and writes nothing) for anything else. */
export function saveWrappedAccent(storage, value) {
  if (!HEX_COLOUR.test(value || '')) return false;
  try {
    storage?.setItem?.(WRAPPED_ACCENT_ENTRY, value.toLowerCase());
    return true;
  } catch {
    return false;
  }
}
