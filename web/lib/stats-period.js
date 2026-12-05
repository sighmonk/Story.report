/**
 * URL state for the statistics page: `?from=YYYY-MM-DD&to=YYYY-MM-DD`.
 *
 * Phase 1 of the analytics module only reads the report already cached in this
 * browser. A requested range that does not match that report cannot be computed
 * without fetching (phase 2), so the resolver reports it instead of inventing
 * numbers.
 */

import { monthKey, monthToRange, rangeToMonths } from './months.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function firstValue(value) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseDateParam(value) {
  const raw = firstValue(value);
  if (typeof raw !== 'string' || !ISO_DATE.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return null;
  return raw;
}

/** `{from, to}` when both params are valid dates in order, otherwise null. */
export function resolveRequestedRange(searchParams = {}) {
  const from = parseDateParam(searchParams.from);
  const to = parseDateParam(searchParams.to);
  if (!from || !to || from > to) return null;
  return { from, to };
}

export function isWholeYear(from, to) {
  return /^\d{4}-01-01$/.test(from || '') && /^\d{4}-12-31$/.test(to || '') && from.slice(0, 4) === to.slice(0, 4);
}

/**
 * January 1 of a year up to a date before December 31 of the same year: the
 * current year in the picker, which must not present future months as data.
 * A range ending on December 31 is a whole year, not year-to-date.
 */
export function isYearToDate(from, to) {
  if (!/^\d{4}-01-01$/.test(from || '')) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to || '')) return false;
  const year = from.slice(0, 4);
  return to.startsWith(`${year}-`) && to >= from && to < `${year}-12-31`;
}

/** Local `YYYY-MM-DD`, so a picker range never comes from UTC midnight. */
export function todayIso(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 'month' | 'months' | 'year' | 'year-to-date' | 'custom' | 'none' */
export function rangeKind(from, to) {
  if (!from || !to) return 'none';
  if (isWholeYear(from, to)) return 'year';
  if (isYearToDate(from, to)) return 'year-to-date';
  const months = rangeToMonths(from, to);
  if (months.length === 1) return 'month';
  if (months.length > 1) return 'months';
  return 'custom';
}

export function sameRange(left, right) {
  return Boolean(left && right && left.from === right.from && left.to === right.to);
}

/** Previous full calendar month in local time, matching the generator default. */
export function defaultRange(now = new Date()) {
  return monthToRange(monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
}

/**
 * The last `count` complete years plus the current one, which ends today and is
 * labelled "(so far)" until December 31 makes it a complete year. Newest first.
 */
export function yearOptions(now = new Date(), count = 5) {
  const currentYear = now.getFullYear();
  const today = todayIso(now);
  const years = [
    {
      year: currentYear,
      label: today === `${currentYear}-12-31` ? String(currentYear) : `${currentYear} (so far)`,
      from: `${currentYear}-01-01`,
      to: today,
    },
  ];
  for (let index = 1; index <= count; index += 1) {
    const year = currentYear - index;
    years.push({ year, label: String(year), from: `${year}-01-01`, to: `${year}-12-31` });
  }
  return years;
}

/**
 * `/stats` range for a wrapped year: the whole year, or January 1 up to today
 * for the year that is still running. Computed on the server so the link cannot
 * disagree with the visitor's clock, and so the picker recognises the range.
 */
export function statsRangeForYear(year, now = new Date()) {
  const numeric = Number(year);
  if (!Number.isInteger(numeric)) return null;
  const today = todayIso(now);
  const from = `${numeric}-01-01`;
  return { from, to: String(numeric) === today.slice(0, 4) ? today : `${numeric}-12-31` };
}

/**
 * @param {{
 *   searchParams?: object,
 *   cachedRange?: {from: string, to: string} | null,
 *   cachedStatsRange?: {from: string, to: string} | null,
 *   now?: Date,
 * }} options
 * @returns {{
 *   requested: {from: string, to: string} | null,
 *   effective: {from: string, to: string},
 *   usesCached: boolean,
 *   source: 'report' | 'stats' | null,
 *   cachedRange: {from: string, to: string} | null,
 *   cachedStatsRange: {from: string, to: string} | null,
 *   notice: null | 'missing' | 'no-report',
 * }}
 */
export function resolveStatsPeriod({
  searchParams = {},
  cachedRange = null,
  cachedStatsRange = null,
  now = new Date(),
} = {}) {
  const requested = resolveRequestedRange(searchParams);

  if (requested) {
    const matchesReport = sameRange(requested, cachedRange);
    const matchesStats = sameRange(requested, cachedStatsRange);
    const source = matchesReport ? 'report' : matchesStats ? 'stats' : null;
    return {
      requested,
      effective: requested,
      usesCached: Boolean(source),
      source,
      cachedRange,
      cachedStatsRange,
      notice: source ? null : cachedRange || cachedStatsRange ? 'missing' : 'no-report',
    };
  }

  if (cachedRange) {
    return {
      requested: null,
      effective: cachedRange,
      usesCached: true,
      source: 'report',
      cachedRange,
      cachedStatsRange,
      notice: null,
    };
  }

  if (cachedStatsRange) {
    return {
      requested: null,
      effective: cachedStatsRange,
      usesCached: true,
      source: 'stats',
      cachedRange,
      cachedStatsRange,
      notice: null,
    };
  }

  return {
    requested: null,
    effective: defaultRange(now),
    usesCached: false,
    source: null,
    cachedRange: null,
    cachedStatsRange: null,
    notice: 'no-report',
  };
}
