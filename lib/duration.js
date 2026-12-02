/**
 * Listening-time formatting for the report.
 *
 * The report only knows an estimate: providers that carry track durations give
 * a measured sum, and every listen without one is charged `UNKNOWN_TRACK_MINUTES`.
 * `formatListeningTime` renders that number with a chosen unit; it never decides
 * what the number is.
 */

export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const UNKNOWN_TRACK_MINUTES = 3.5;

export const TIME_UNITS = ['auto', 'hours', 'minutes'];
export const DEFAULT_TIME_UNIT = 'auto';

/** Falls back to `auto` for an unknown value so a bad override cannot break a render. */
export function normalizeTimeUnit(value) {
  const unit = String(value || '').trim().toLowerCase();
  return TIME_UNITS.includes(unit) ? unit : DEFAULT_TIME_UNIT;
}

function groupThousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * `auto` keeps the historic strings ("3 days, 21 hours", "45 minutes").
 * `hours` always uses hours, with one decimal below ten. `minutes` always uses
 * whole minutes. All variants round from whole minutes, so a value can never
 * print "60 minutes" as a leftover of hour rounding.
 */
export function formatListeningTime(totalMs, unit = DEFAULT_TIME_UNIT) {
  const minutes = Math.max(0, Math.round((Number(totalMs) || 0) / MS_PER_MINUTE));
  const normalized = normalizeTimeUnit(unit);

  if (normalized === 'minutes') {
    return `${groupThousands(minutes)} min`;
  }

  if (normalized === 'hours') {
    if (minutes === 0) return '0 h';
    const hours = Math.round((minutes / 60) * 10) / 10;
    if (hours >= 10) return `${groupThousands(Math.round(hours))} h`;
    return `${hours.toFixed(1)} h`;
  }

  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const rest = minutes % 60;

  const parts = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (rest > 0 && days === 0) parts.push(`${rest} ${rest === 1 ? 'minute' : 'minutes'}`);

  return parts.join(', ') || '0 minutes';
}

/**
 * Adds the known durations and charges every listen without one at
 * `UNKNOWN_TRACK_MINUTES`, reporting how much of the total is estimated.
 */
export function summarizeListeningTime(listens = []) {
  let measuredMs = 0;
  let unknownListens = 0;

  for (const listen of Array.isArray(listens) ? listens : []) {
    const durationMs = Number(listen?.durationMs);
    if (Number.isFinite(durationMs) && durationMs > 0) {
      measuredMs += durationMs;
    } else {
      unknownListens += 1;
    }
  }

  const estimatedMs = Math.round(unknownListens * UNKNOWN_TRACK_MINUTES * MS_PER_MINUTE);

  return {
    totalMs: measuredMs + estimatedMs,
    measuredMs,
    estimatedMs,
    unknownListens,
    estimated: estimatedMs > 0,
  };
}
