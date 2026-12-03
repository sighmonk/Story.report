/**
 * Yearly wrapped aggregation.
 *
 * Every number comes from the same fetched listen set for one local calendar
 * year (AGENTS.md invariant 2). The monthly report keeps its own module; this
 * one produces the extra rhythm figures the year deck draws.
 */

import { toListenMs } from './listens.js';
import { summarizeListeningTime } from './duration.js';
import { buildPerDayCounts, busiestDays, playsByHour, playsByWeekday } from './rhythm.js';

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

function artistIdentity(listen) {
  return String(listen?.artist || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function albumIdentity(listen) {
  const key = String(listen?.albumKey || '').trim();
  if (key) return key;
  return `${artistIdentity(listen)}|${String(listen?.album || '').trim().toLowerCase()}`;
}

/**
 * Plays per month plus the two extra series the deck draws: listening time
 * (estimated like the rest of the report) and the number of different artists
 * heard in that month.
 */
export function monthlyBuckets(listens) {
  const entries = Array.from({ length: 12 }, () => []);
  for (const listen of listens) entries[listenDate(listen).getMonth()].push(listen);

  return entries.map((monthListens, index) => {
    const listening = wrappedListening(monthListens);
    return {
      month: index + 1,
      label: MONTH_LABELS[index],
      short: MONTH_LABELS[index][0],
      count: monthListens.length,
      listeningMs: listening.totalMs,
      listeningEstimated: listening.estimated,
      artists: new Set(monthListens.map(artistIdentity).filter(Boolean)).size,
      albums: new Set(monthListens.map(albumIdentity).filter(Boolean)).size,
    };
  });
}

/** Monday of the local calendar week that contains `date`. */
function startOfLocalWeek(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

/** The Monday-first week with the most plays, labelled by its Monday. */
export function busiestWeek(listens) {
  const counts = new Map();
  for (const listen of listens) {
    const key = localDayKey(startOfLocalWeek(listenDate(listen)));
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  let best = null;
  for (const [key, count] of counts) {
    if (!best || count > best.count) best = { key, count };
  }
  if (!best) return null;

  const [year, month, day] = best.key.split('-').map(Number);
  const to = new Date(year, month - 1, day + 6);
  return {
    from: best.key,
    to: localDayKey(to),
    count: best.count,
    label: `${day} ${MONTH_LABELS[month - 1]} ${year}`,
  };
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

/**
 * Plays per weekday (Monday first) and hour of day, for the primaviz heatmap.
 * Values are plain numbers so they can go straight into the Typst template.
 */
export function hourWeekdayCounts(listens) {
  const values = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const listen of listens) {
    const date = listenDate(listen);
    values[(date.getDay() + 6) % 7][date.getHours()] += 1;
  }
  return {
    rows: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    cols: Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')),
    values,
  };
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

/**
 * One entry per local calendar day of the range, zero-filled, with a 0–4 level
 * for the year heatmap. Days come from the range rather than from the listens,
 * so a quiet week still occupies its place in the calendar.
 */
export function dailyCounts(listens, fromMs, toMs) {
  const counts = buildPerDayCounts(listens);
  const start = new Date(fromMs);
  const end = new Date(toMs);
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());

  const days = [];
  while (cursor <= last && days.length < 400) {
    const date = localDayKey(cursor);
    days.push({ date, weekday: cursor.getDay(), count: counts.get(date) || 0 });
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
  }

  const peak = days.reduce((max, day) => Math.max(max, day.count), 0);
  return days.map((day) => ({
    ...day,
    level: day.count === 0 || peak === 0 ? 0 : Math.min(4, Math.ceil((day.count / peak) * 4)),
  }));
}

/**
 * The estimated listening time, the same way the monthly report computes it:
 * measured durations plus 3.5 minutes for every listen that has none.
 */
export function wrappedListening(listens) {
  const summary = summarizeListeningTime(listens);
  return { totalMs: summary.totalMs, estimated: summary.estimated };
}

export function busiestDay(listens) {
  const { busiest } = busiestDays(listens);
  if (!busiest) return null;
  const [year, month, day] = busiest.date.split('-').map(Number);
  return {
    date: busiest.date,
    label: `${day} ${MONTH_LABELS[month - 1]} ${year}`,
    plays: busiest.plays,
  };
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
  const daily = dailyCounts(inRange, range.fromMs, range.toMs);
  const activeDays = daily.filter((day) => day.count > 0).length;
  const listening = wrappedListening(inRange);

  return {
    year: range.year,
    label: range.label,
    range: { fromMs: range.fromMs, toMs: range.toMs },
    generatedAt,
    plays: total,
    listeningMs: listening.totalMs,
    listeningEstimated: listening.estimated,
    sparse: total > 0 && total < 30,
    months,
    daily,
    activeDays,
    averagePerActiveDay: activeDays ? total / activeDays : 0,
    busiestDay: busiestDay(inRange),
    busiestWeek: busiestWeek(inRange),
    busiestMonth: busiestMonth(months),
    quietestMonth: months.filter((month) => month.count > 0).sort((a, b) => a.count - b.count)[0] || null,
    streak: longestStreak(inRange),
    weekday: weekdayPeak(inRange),
    hour: hourPeak(inRange),
    hours: playsByHour(inRange),
    weekdays: playsByWeekday(inRange),
    hourWeekday: hourWeekdayCounts(inRange),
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
