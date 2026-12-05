/**
 * Calendar-month helpers for the period picker. Everything is local time because
 * the report window is local time as well (see getDateRange in index.js).
 */

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function pad(value) {
  return String(value).padStart(2, '0');
}

export function isMonthKey(value) {
  return typeof value === 'string' && MONTH_KEY.test(value);
}

/** `2026-11` for a Date, in local time. */
export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Local ISO date (`YYYY-MM-DD`) without the UTC shift of toISOString(). */
export function localIsoDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Nov 2026" for a month key. */
export function monthLabel(key) {
  if (!isMonthKey(key)) return '';
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' }).format(
    new Date(year, month - 1, 1)
  );
}

/** First day 00:00 to last day 23:59 of the month, as `YYYY-MM-DD`. */
export function monthToRange(key) {
  if (!isMonthKey(key)) return { from: '', to: '' };
  const [year, month] = key.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return { from: `${key}-01`, to: `${key}-${pad(lastDay)}` };
}

/**
 * The complete months before the current one, newest first. The current month is
 * excluded because it is not over yet, which matches the default report period.
 */
export function lastMonths(now = new Date(), count = 12) {
  const months = [];
  for (let index = 1; index <= count; index += 1) {
    const key = monthKey(new Date(now.getFullYear(), now.getMonth() - index, 1));
    months.push({ key, label: monthLabel(key), ...monthToRange(key) });
  }
  return months;
}

/** Inclusive list of month keys between two month keys. */
export function monthsBetween(first, second) {
  if (!isMonthKey(first) || !isMonthKey(second)) return [];
  const [start, end] = first <= second ? [first, second] : [second, first];
  let [year, month] = start.split('-').map(Number);
  const [endYear, endMonth] = end.split('-').map(Number);

  const keys = [];
  while (year < endYear || (year === endYear && month <= endMonth)) {
    keys.push(`${year}-${pad(month)}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}

/**
 * The month keys a `from`/`to` pair covers, or `[]` when either date is not a
 * whole-month boundary (a manual partial range selects no tile).
 */
export function rangeToMonths(from, to) {
  if (typeof from !== 'string' || typeof to !== 'string') return [];
  if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || from > to) return [];

  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];

  const startKey = monthKey(start);
  const endKey = monthKey(end);
  if (from !== monthToRange(startKey).from || to !== monthToRange(endKey).to) return [];

  return monthsBetween(startKey, endKey);
}

/** Smallest to largest selection as one contiguous `from`/`to` pair. */
export function monthsToRange(keys = []) {
  const valid = [...new Set(keys)].filter(isMonthKey).sort();
  if (valid.length === 0) return { from: '', to: '' };
  return {
    from: monthToRange(valid[0]).from,
    to: monthToRange(valid[valid.length - 1]).to,
  };
}

/**
 * Click behaviour for the tiles:
 * - plain click selects that month alone; clicking the only selected month
 *   clears the selection (back to the default period);
 * - Shift/Ctrl/Cmd-click extends from the anchor to the clicked month and always
 *   produces a contiguous range;
 * - extending without an anchor in the selection resets to the clicked month.
 */
export function toggleMonthSelection(selected = [], clicked, { extend = false, anchor = null } = {}) {
  if (!isMonthKey(clicked)) return [...selected];

  const keys = [...new Set(selected)].filter(isMonthKey).sort();
  if (extend && anchor && keys.includes(anchor)) {
    return monthsBetween(anchor, clicked);
  }
  if (keys.length === 1 && keys[0] === clicked) return [];
  return [clicked];
}

/**
 * Multi-select click behaviour: a tap adds or removes that month, keeping the
 * other months. The selection may be non-contiguous; `monthsToRange` then spans
 * from the first to the last selected month. Used by the touch-friendly
 * "Select multiple" mode, where no modifier key is available.
 */
export function toggleMonthInMultiSelect(selected = [], clicked) {
  if (!isMonthKey(clicked)) return [...selected];

  const keys = [...new Set(selected)].filter(isMonthKey).sort();
  if (keys.includes(clicked)) return keys.filter((key) => key !== clicked);
  return [...keys, clicked].sort();
}

/**
 * Month keys covered by a cached `monthRange` ({ from, to } in epoch seconds).
 * Kept here so the server component and its tests share one implementation.
 */
export function epochRangeToMonths(range) {
  if (!range || !Number.isFinite(range.from) || !Number.isFinite(range.to)) return [];
  return rangeToMonths(
    localIsoDate(new Date(range.from * 1000)),
    localIsoDate(new Date(range.to * 1000))
  );
}
