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
