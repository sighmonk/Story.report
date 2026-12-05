/**
 * Request rules for `/api/stats`: a bounded date range, the previous range of
 * the same length, and readable messages for provider failures.
 *
 * Pure and dependency-free so the route and the tests agree on the same rules.
 */

import { parseDateParam, rangeKind } from './stats-period.js';

export const STATS_MAX_DAYS = 400;
export const STATS_MAX_LISTENS = 100_000;
export const STATS_SOURCES = ['listenbrainz', 'lastfm'];

// A cold range is bounded only by provider latency: up to 100 listen pages with
// three attempts each plus the tag pipeline. The route gives the whole request
// this wall-clock budget and answers 504 when it is exhausted.
export const STATS_TIME_BUDGET_MS = 60_000;

/** `STATS_TIMEOUT_MS`, defaulting to one minute; 0 disables the budget. */
export function statsTimeBudgetMs(env = process.env) {
  const parsed = Number.parseFloat(env?.STATS_TIMEOUT_MS ?? '');
  if (!Number.isFinite(parsed) || parsed < 0) return STATS_TIME_BUDGET_MS;
  return Math.floor(parsed);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function dayNumber(date) {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function isoFromDayNumber(value) {
  return new Date(value).toISOString().slice(0, 10);
}

export function dayCount(from, to) {
  return Math.round((dayNumber(to) - dayNumber(from)) / MS_PER_DAY) + 1;
}

export function shiftDate(date, deltaDays) {
  return isoFromDayNumber(dayNumber(date) + deltaDays * MS_PER_DAY);
}

export function previousRange({ from, to }) {
  const days = dayCount(from, to);
  const previousTo = shiftDate(from, -1);
  return { from: shiftDate(previousTo, -(days - 1)), to: previousTo };
}

export function todayIso(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function normalizeStatsSource(value) {
  const source = String(value || '').trim().toLowerCase();
  return source === 'lastfm' ? 'lastfm' : 'listenbrainz';
}

export function validateStatsRange(
  input = {},
  { now = new Date(), maxDays = STATS_MAX_DAYS } = {}
) {
  const from = parseDateParam(input.from);
  const to = parseDateParam(input.to);
  if (!from || !to) {
    return { ok: false, status: 400, error: 'Choose a valid start and end date.' };
  }
  if (from > to) {
    return { ok: false, status: 400, error: 'The start date must not be after the end date.' };
  }
  if (to > todayIso(now)) {
    return { ok: false, status: 400, error: 'The end date cannot be in the future.' };
  }
  const days = dayCount(from, to);
  if (days > maxDays) {
    return {
      ok: false,
      status: 400,
      error: `Choose a range of at most ${maxDays} days (one year plus a little).`,
    };
  }
  return { ok: true, body: { from, to, days, kind: rangeKind(from, to) } };
}

export function statsRangeLabel(from, to) {
  return from === to ? from : `${from} – ${to}`;
}

export function describeStatsError(error) {
  const status = Number(error?.status) || 0;
  if (error?.name === 'UserNotFoundError' || error?.code === 'user_not_found') {
    return error.message || 'No account found with that username for the selected source.';
  }
  if (status === 404) return 'No account found with that username for the selected source.';
  if (status === 403) return 'The data source refused the request. Check the account and API key.';
  if (status === 429) return 'The data source is rate limiting this server. Try again in a minute.';
  if (status >= 500) return 'The data source is unavailable right now. Try again shortly.';
  if (status) return `The data source answered HTTP ${status}.`;
  return error?.message || 'Could not fetch listens.';
}
