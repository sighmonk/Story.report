/**
 * Listening analytics for the `/stats` page.
 *
 * Every function is pure: it takes the cached `report.json` (the file the
 * renderer already wrote for this browser) and returns a small view model, so
 * the page never talks to a data source and every number stays testable.
 *
 * Calendar and clock buckets use the process timezone because the report month
 * window is local time as well. Listeners outside the report window are ignored
 * so the page can never mix two periods.
 */

import { orderCloudWords } from '../../lib/wordcloud.js';

/** Average track length used for listens that carry no `durationMs`. */
export const UNKNOWN_TRACK_MINUTES = 3.5;

/** Below this many scrobbles the distributions are not worth reading. */
export const SPARSE_SCROBBLE_LIMIT = 30;

/** Rows kept in each top-items table. */
export const TOP_ITEM_LIMIT = 10;

const MS_PER_MINUTE = 60 * 1000;
const SECONDS_THRESHOLD = 1e12;
const MAX_RANGE_DAYS = 400;
const HOURS_PER_DAY = 24;
const DAYS_PER_WEEK = 7;

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_LABELS = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

function pad(value) {
  return String(value).padStart(2, '0');
}

function bumpName(names, name) {
  const value = String(name || '').trim();
  if (!value) return;
  names.set(value, (names.get(value) || 0) + 1);
}

// Most frequent spelling wins; ties keep the first one seen (Map order).
function dominantName(names, fallback = '') {
  let best = fallback;
  let bestCount = -1;
  for (const [name, count] of names) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** `monthRange.from`/`to` and provider listens may arrive in seconds. */
function toMillis(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return number < SECONDS_THRESHOLD ? number * 1000 : number;
}

function startOfLocalDay(ms) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function nextLocalDay(ms) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function localDayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function usableListens(report, fromMs, toMs) {
  const listens = Array.isArray(report?.listens) ? report.listens : [];
  const result = [];
  for (const listen of listens) {
    const listenedAt = toMillis(listen?.listenedAt);
    if (listenedAt === null) continue;
    if (fromMs !== null && listenedAt < fromMs) continue;
    if (toMs !== null && listenedAt > toMs) continue;
    result.push({ ...listen, listenedAt });
  }
  return result;
}

function resolveRange(monthRange, listens) {
  let fromMs = toMillis(monthRange?.from);
  let toMs = toMillis(monthRange?.to);

  if (fromMs === null || toMs === null) {
    let min = null;
    let max = null;
    for (const listen of listens) {
      if (min === null || listen.listenedAt < min) min = listen.listenedAt;
      if (max === null || listen.listenedAt > max) max = listen.listenedAt;
    }
    fromMs = fromMs === null ? min : fromMs;
    toMs = toMs === null ? max : toMs;
  }

  if (fromMs !== null && toMs !== null && fromMs > toMs) {
    const swap = fromMs;
    fromMs = toMs;
    toMs = swap;
  }

  return {
    fromMs,
    toMs,
    label: String(monthRange?.label || ''),
    // Local calendar dates: toISOString() would shift a local midnight east of
    // UTC to the previous day and break range comparisons.
    from: fromMs === null ? null : localDayKey(new Date(startOfLocalDay(fromMs))),
    to: toMs === null ? null : localDayKey(new Date(startOfLocalDay(toMs))),
  };
}

/** One entry per calendar day in `[fromMs, toMs]`, zero-filled and dense. */
export function buildPerDay(fromMs, toMs, listens) {
  if (fromMs === null || toMs === null) return [];

  const counts = new Map();
  for (const listen of listens) {
    const key = localDayKey(new Date(listen.listenedAt));
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const days = [];
  let cursor = startOfLocalDay(fromMs);
  const end = startOfLocalDay(toMs);

  while (cursor <= end && days.length < MAX_RANGE_DAYS) {
    const date = new Date(cursor);
    const dateKey = localDayKey(date);
    days.push({
      date: dateKey,
      day: date.getDate(),
      month: date.getMonth() + 1,
      weekday: date.getDay(),
      count: counts.get(dateKey) || 0,
    });
    cursor = nextLocalDay(cursor);
  }

  const peak = days.reduce((max, day) => Math.max(max, day.count), 0);
  return days.map((day) => ({
    ...day,
    level: day.count === 0 || peak === 0 ? 0 : Math.min(4, Math.ceil((day.count / peak) * 4)),
  }));
}

export function bucketHours(listens) {
  const counts = new Array(HOURS_PER_DAY).fill(0);
  for (const listen of listens) {
    counts[new Date(listen.listenedAt).getHours()] += 1;
  }
  const total = listens.length;
  return counts.map((count, hour) => ({
    hour,
    label: `${pad(hour)}:00`,
    count,
    share: total ? count / total : 0,
  }));
}

/** Monday-first week, so the busiest part of the week sits next to the bars. */
export function bucketWeekdays(listens) {
  const counts = new Array(DAYS_PER_WEEK).fill(0);
  for (const listen of listens) {
    counts[new Date(listen.listenedAt).getDay()] += 1;
  }
  const total = listens.length;
  return WEEKDAY_ORDER.map((weekdayNameIndex) => ({
    weekday: weekdayNameIndex,
    label: WEEKDAY_LABELS[weekdayNameIndex],
    short: WEEKDAY_LABELS[weekdayNameIndex].slice(0, 3),
    count: counts[weekdayNameIndex],
    share: total ? counts[weekdayNameIndex] / total : 0,
  }));
}

/**
 * Sums known durations and charges every listen without one at
 * `UNKNOWN_TRACK_MINUTES`, keeping the estimated part visible.
 */
export function estimateListeningTime(listens) {
  let knownMs = 0;
  let unknownListens = 0;

  for (const listen of listens) {
    const durationMs = Number(listen.durationMs);
    if (Number.isFinite(durationMs) && durationMs > 0) {
      knownMs += durationMs;
    } else {
      unknownListens += 1;
    }
  }

  const estimatedMs = Math.round(unknownListens * UNKNOWN_TRACK_MINUTES * MS_PER_MINUTE);
  const totalMs = knownMs + estimatedMs;

  return {
    totalMs,
    knownMs,
    estimatedMs,
    estimatedMinutes: Math.round(unknownListens * UNKNOWN_TRACK_MINUTES),
    unknownListens,
    estimatedShare: totalMs > 0 ? estimatedMs / totalMs : 0,
  };
}

/** Artists are merged by name like `lib/aggregate.js`, so counts match the story. */
export function collectArtists(listens) {
  const groups = new Map();
  for (const listen of listens) {
    const key = listen.artistKey || normalizeName(listen.artist);
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = { key, playcount: 0, names: new Map() };
      groups.set(key, group);
    }
    group.playcount += 1;
    bumpName(group.names, listen.artist);
  }

  const merged = new Map();
  for (const group of groups.values()) {
    const name = dominantName(group.names, group.key);
    const mergeKey = normalizeName(name) || group.key;
    const existing = merged.get(mergeKey);
    if (!existing) {
      merged.set(mergeKey, { key: group.key, name, playcount: group.playcount });
      continue;
    }
    existing.playcount += group.playcount;
  }

  return [...merged.values()].map((entry) => ({
    key: entry.key,
    name: entry.name,
    playcount: entry.playcount,
  }));
}

function collectItems(listens, keyField, nameField) {
  const groups = new Map();
  for (const listen of listens) {
    const key = listen[keyField];
    const name = String(listen[nameField] || '').trim();
    if (!key || !name) continue;
    let group = groups.get(key);
    if (!group) {
      group = { key, playcount: 0, names: new Map(), artistNames: new Map() };
      groups.set(key, group);
    }
    group.playcount += 1;
    bumpName(group.names, name);
    bumpName(group.artistNames, listen.artist);
  }

  return [...groups.values()].map((group) => ({
    key: group.key,
    name: dominantName(group.names),
    artist: dominantName(group.artistNames),
    playcount: group.playcount,
  }));
}

export function collectAlbums(listens) {
  return collectItems(listens, 'albumKey', 'album');
}

export function collectTracks(listens) {
  return collectItems(listens, 'trackKey', 'track');
}

function rank(items, totalPlays, limit = TOP_ITEM_LIMIT) {
  return items
    .slice()
    .sort(
      (left, right) =>
        right.playcount - left.playcount ||
        left.name.localeCompare(right.name) ||
        String(left.artist || '').localeCompare(String(right.artist || ''))
    )
    .slice(0, limit)
    .map((item, index) => ({
      ...item,
      rank: index + 1,
      share: totalPlays ? item.playcount / totalPlays : 0,
    }));
}

export function buildTags(topTags, limit = 24) {
  const entries = (Array.isArray(topTags) ? topTags : [])
    .map((tag) => ({ name: String(tag?.name || '').trim(), count: Number(tag?.count) || 0 }))
    .filter((tag) => tag.name && tag.count > 0)
    .sort(
      (left, right) =>
        right.count - left.count || left.name.localeCompare(right.name, 'en')
    )
    .slice(0, limit);

  const peak = entries.reduce((max, tag) => Math.max(max, tag.count), 0);
  return orderCloudWords(entries.map((tag) => ({ ...tag, weight: peak ? tag.count / peak : 0 })));
}

export function formatListeningTime(totalMs) {
  const minutes = Math.round((Number(totalMs) || 0) / MS_PER_MINUTE);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatPercent(share) {
  const percent = (Number(share) || 0) * 100;
  if (percent <= 0) return '0%';
  if (percent < 0.1) return '<0.1%';
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

/**
 * The whole page view model. An empty or missing report still returns the full
 * shape (`hasData: false`) so the page can render an empty state without
 * branching over every section.
 */
export function buildStatsView(report) {
  const monthRange = report?.monthRange || null;
  const range = resolveRange(monthRange, usableListens(report, null, null));
  const listens = usableListens(report, range.fromMs, range.toMs);

  const perDay = buildPerDay(range.fromMs, range.toMs, listens);
  const hours = bucketHours(listens);
  const weekdays = bucketWeekdays(listens);
  const artists = collectArtists(listens);
  const albums = collectAlbums(listens);
  const tracks = collectTracks(listens);
  const total = listens.length;
  const activeDays = perDay.filter((day) => day.count > 0).length;
  const busiestDay = perDay.reduce(
    (best, day) => (best === null || day.count > best.count ? day : best),
    null
  );

  return {
    hasData: total > 0,
    sparse: total > 0 && total < SPARSE_SCROBBLE_LIMIT,
    username: String(report?.userInfo?.username || ''),
    source: String(report?.source || ''),
    generatedAt: report?.generatedAt || null,
    range: {
      from: range.from,
      to: range.to,
      label: range.label,
      days: perDay.length,
      activeDays,
      busiestDay: busiestDay && busiestDay.count > 0 ? busiestDay : null,
      averagePerDay: perDay.length ? total / perDay.length : 0,
    },
    totals: {
      scrobbles: total,
      artists: artists.length,
      albums: albums.length,
      tracks: tracks.length,
      listeningTime: estimateListeningTime(listens),
    },
    topArtists: rank(artists, total),
    topAlbums: rank(albums, total),
    topTracks: rank(tracks, total),
    perDay,
    hours,
    weekdays,
    tags: buildTags(report?.topTags),
  };
}
