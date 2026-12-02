/**
 * Yearly wrapped aggregation.
 *
 * Every number comes from the same fetched listen set for one local calendar
 * year (AGENTS.md invariant 2). The monthly report keeps its own module; this
 * one produces the extra rhythm figures the year deck draws.
 */

import { toListenMs } from './listens.js';

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const WEEKDAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

/** First day 00:00 to last day 23:59:59.999 of a local calendar year. */
export function yearRange(year) {
  const numeric = Number(year);
  if (!Number.isInteger(numeric)) throw new Error('A wrapped year must be a whole number.');
  return {
    year: numeric,
    fromMs: new Date(numeric, 0, 1, 0, 0, 0, 0).getTime(),
    toMs: new Date(numeric, 11, 31, 23, 59, 59, 999).getTime(),
    label: String(numeric),
  };
}

export function usableListens(listens, fromMs, toMs) {
  const result = [];
  for (const listen of Array.isArray(listens) ? listens : []) {
    const listenedAt = toListenMs(listen?.listenedAt);
    if (!Number.isFinite(listenedAt)) continue;
    if (listenedAt < fromMs || listenedAt > toMs) continue;
    result.push({ ...listen, listenedAt });
  }
  return result;
}

/** Local calendar date of a listen, whatever unit its provider used. */
function listenDate(listen) {
  return new Date(toListenMs(listen?.listenedAt));
}

export function monthlyBuckets(listens) {
  const counts = new Array(12).fill(0);
  for (const listen of listens) {
    counts[listenDate(listen).getMonth()] += 1;
  }
  return counts.map((count, index) => ({
    month: index + 1,
    label: MONTH_LABELS[index],
    short: MONTH_LABELS[index][0],
    count,
  }));
}

export function busiestMonth(months) {
  let best = null;
  for (const month of months) {
    if (month.count > 0 && (!best || month.count > best.count)) best = month;
  }
  return best;
}

/** Longest run of consecutive local days with at least one play. */
export function longestStreak(listens) {
  if (listens.length === 0) return { days: 0, from: null, to: null };

  const days = [...new Set(listens.map((listen) => localDayKey(listenDate(listen))))].sort();

  let best = { days: 0, from: days[0], to: days[0] };
  let runStart = days[0];
  let previous = days[0];
  let runLength = 1;

  const nextDay = (key) => {
    const [year, month, day] = key.split('-').map(Number);
    return localDayKey(new Date(year, month - 1, day + 1));
  };

  for (let index = 1; index < days.length; index += 1) {
    if (days[index] === nextDay(previous)) {
      runLength += 1;
    } else {
      runLength = 1;
      runStart = days[index];
    }
    if (runLength > best.days) best = { days: runLength, from: runStart, to: days[index] };
    previous = days[index];
  }

  if (best.days === 0) best = { days: 1, from: days[0], to: days[0] };
  return best;
}

export function weekdayPeak(listens) {
  const counts = new Array(7).fill(0);
  for (const listen of listens) counts[listenDate(listen).getDay()] += 1;
  let index = 0;
  for (let day = 1; day < 7; day += 1) if (counts[day] > counts[index]) index = day;
  return { index, label: WEEKDAY_LABELS[index], count: counts[index] };
}

export function hourPeak(listens) {
  const counts = new Array(24).fill(0);
  for (const listen of listens) counts[listenDate(listen).getHours()] += 1;
  let hour = 0;
  for (let candidate = 1; candidate < 24; candidate += 1) {
    if (counts[candidate] > counts[hour]) hour = candidate;
  }
  return { hour, count: counts[hour] };
}

/** Share of all plays taken by the first `count` artists. */
export function concentration(topArtists, total, count = 5) {
  if (!total) return 0;
  const top = topArtists.slice(0, count).reduce((sum, artist) => sum + (artist.playcount || 0), 0);
  return Math.min(1, top / total);
}

/**
 * @param {{year: number, listens: Array, aggregate: object, topTags?: Array, generatedAt?: string}} input
 */
export function buildWrapped({ year, listens, aggregate, topTags = [], generatedAt = null }) {
  const range = yearRange(year);
  const inRange = usableListens(listens, range.fromMs, range.toMs);
  const months = monthlyBuckets(inRange);
  const topArtists = Array.isArray(aggregate?.topArtists) ? aggregate.topArtists : [];
  const total = inRange.length;

  return {
    year: range.year,
    label: range.label,
    range: { fromMs: range.fromMs, toMs: range.toMs },
    generatedAt,
    plays: total,
    sparse: total > 0 && total < 30,
    months,
    busiestMonth: busiestMonth(months),
    quietestMonth: months.filter((month) => month.count > 0).sort((a, b) => a.count - b.count)[0] || null,
    streak: longestStreak(inRange),
    weekday: weekdayPeak(inRange),
    hour: hourPeak(inRange),
    concentration: concentration(topArtists, total),
    topArtists,
    topAlbums: Array.isArray(aggregate?.topAlbums) ? aggregate.topAlbums : [],
    topTracks: Array.isArray(aggregate?.topTracks) ? aggregate.topTracks : [],
    uniqueArtists: aggregate?.uniqueArtists ?? topArtists.length,
    uniqueAlbums: aggregate?.uniqueAlbums ?? 0,
    uniqueTracks: aggregate?.uniqueTracks ?? 0,
    topTags,
  };
}
