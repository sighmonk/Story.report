/**
 * Time-shaped aggregates for the optional report modules.
 *
 * Everything is derived from the same normalised listen list as the rest of the
 * report and bucketed in local time, so "busiest day" and the hour strip match
 * what the listener experienced. Results are stored in `report.json` so `/stats`
 * can reuse them instead of recomputing.
 */

import { toListenMs } from './listens.js';

const MS_PER_DAY = 86_400_000;

function dayKey(timestamp) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Local calendar day index (DST-safe: built from the date parts, not epoch ms). */
function dayIndex(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function buildPerDayCounts(listens = []) {
  const counts = new Map();
  for (const listen of Array.isArray(listens) ? listens : []) {
    const timestamp = toListenMs(listen?.listenedAt);
    if (!Number.isFinite(timestamp)) continue;
    const key = dayKey(timestamp);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return new Map([...counts.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

/**
 * The busiest day and the quietest day that still has a play. Ties go to the
 * earliest date, so the value is stable across runs.
 */
export function busiestDays(listens = []) {
  const counts = buildPerDayCounts(listens);
  if (counts.size === 0) return { busiest: null, quietest: null, activeDays: 0 };

  let busiest = null;
  let quietest = null;
  for (const [date, plays] of counts) {
    if (!busiest || plays > busiest.plays) busiest = { date, plays };
    if (!quietest || plays < quietest.plays) quietest = { date, plays };
  }
  return { busiest, quietest, activeDays: counts.size };
}

/** 24 buckets, local hour of the listen. */
export function playsByHour(listens = []) {
  const hours = new Array(24).fill(0);
  for (const listen of Array.isArray(listens) ? listens : []) {
    const timestamp = toListenMs(listen?.listenedAt);
    if (!Number.isFinite(timestamp)) continue;
    hours[new Date(timestamp).getHours()] += 1;
  }
  return hours;
}

/** Seven buckets, Monday first. */
export function playsByWeekday(listens = []) {
  const days = new Array(7).fill(0);
  for (const listen of Array.isArray(listens) ? listens : []) {
    const timestamp = toListenMs(listen?.listenedAt);
    if (!Number.isFinite(timestamp)) continue;
    days[(new Date(timestamp).getDay() + 6) % 7] += 1;
  }
  return days;
}

/** Longest run of consecutive local days with at least one play. */
export function longestStreak(listens = []) {
  const keys = [...buildPerDayCounts(listens).keys()];
  if (keys.length === 0) return { days: 0, from: null, to: null };

  let best = { days: 1, from: keys[0], to: keys[0] };
  let runStart = keys[0];
  let previous = dayIndex(keys[0]);

  for (let index = 1; index < keys.length; index += 1) {
    const current = dayIndex(keys[index]);
    if (current === previous + 1) {
      const days = current - dayIndex(runStart) + 1;
      if (days > best.days) best = { days, from: runStart, to: keys[index] };
    } else {
      runStart = keys[index];
    }
    previous = current;
  }
  return best;
}

/** Share of all plays held by the top `count` artists. */
export function topArtistConcentration(topArtists = [], totalPlays = 0, count = 5) {
  const artists = (Array.isArray(topArtists) ? topArtists : []).slice(0, count);
  const plays = artists.reduce((sum, artist) => sum + (Number(artist?.playcount) || 0), 0);
  const total = Number(totalPlays) || 0;
  return {
    count: artists.length,
    plays,
    total,
    share: total > 0 ? plays / total : 0,
  };
}

/** All time-shaped aggregates in one object, ready for `report.json`. */
export function buildRhythm(listens = []) {
  return {
    perDay: [...buildPerDayCounts(listens).entries()].map(([date, plays]) => ({ date, plays })),
    busiestDays: busiestDays(listens),
    hours: playsByHour(listens),
    weekdays: playsByWeekday(listens),
    streak: longestStreak(listens),
  };
}
