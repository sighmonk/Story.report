/**
 * Local-time parsing of the `REPORT_DATE_FROM` / `REPORT_DATE_TO` overrides.
 *
 * The report window is local time (AGENTS.md invariant 1), so the overrides must
 * be parsed as local dates. `new Date('2026-10-31T23:59:59Z')` is already
 * 1 November in any timezone east of UTC, which shifted both the data window and
 * the printed label by the UTC offset.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` at local midnight, or `null` when the value is not a real date. */
export function parseLocalDate(value) {
  const match = ISO_DATE.exec(String(value ?? '').trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * The inclusive local window for a `from`/`to` pair: first day 00:00:00.000 to
 * last day 23:59:59.999. Returns `null` when either side is invalid or reversed.
 */
export function localDateWindow(from, to) {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (!start || !end) return null;

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);
  if (end < start) return null;

  return { start, end };
}

/** Epoch seconds for a Date, floored like the rest of the report. */
export function toEpochSeconds(date) {
  return Math.floor(date.getTime() / 1000);
}
