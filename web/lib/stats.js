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
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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

/**
 * Buckets the dense per-day series into Monday-first calendar columns: one
 * column per week and seven cells per column, so a year grows sideways instead
 * of down. Padding slots are `null`; `label` names the week that starts a new
 * month so the calendar can carry a month header.
 */
export function buildHeatmapWeeks(perDay) {
  const days = Array.isArray(perDay) ? perDay : [];
  const weekdays = WEEKDAY_ORDER.map((weekday) => ({
    weekday,
    label: WEEKDAY_LABELS[weekday],
    short: WEEKDAY_LABELS[weekday].slice(0, 3),
  }));
  if (!days.length) return { weeks: [], weekdays };

  const weeks = [];
  let week = null;
  let previousColumn = null;
  let lastMonth = null;

  for (const day of days) {
    const column = (Number(day.weekday) + 6) % 7;
    // The series is dense and chronological, so a column that does not move
    // forward starts the next week.
    if (!week || column <= previousColumn) {
      week = { key: `week-${weeks.length}`, label: '', days: new Array(DAYS_PER_WEEK).fill(null) };
      weeks.push(week);
    }
    week.days[column] = day;
    previousColumn = column;
    if (day.month !== lastMonth) {
      week.label = MONTH_LABELS[(Number(day.month) || 1) - 1] || '';
      lastMonth = day.month;
    }
  }

  return { weeks, weekdays };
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

/** Most frequent non-empty artwork URL in a group (the release the host played most). */
function dominantArtwork(urls) {
  return dominantName(urls, '');
}

/** Artists are merged by name like `lib/aggregate.js`, so counts match the story. */
export function collectArtists(listens) {
  const groups = new Map();
  for (const listen of listens) {
    const key = listen.artistKey || normalizeName(listen.artist);
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = { key, playcount: 0, names: new Map(), artworkUrls: new Map(), mbids: new Set() };
      groups.set(key, group);
    }
    group.playcount += 1;
    bumpName(group.names, listen.artist);
    bumpName(group.artworkUrls, listen.artworkUrl);
    for (const mbid of listen.artistMbids || []) group.mbids.add(String(mbid));
  }

  const merged = new Map();
  for (const group of groups.values()) {
    const name = dominantName(group.names, group.key);
    const mergeKey = normalizeName(name) || group.key;
    const existing = merged.get(mergeKey);
    if (!existing) {
      merged.set(mergeKey, {
        key: group.key,
        name,
        playcount: group.playcount,
        artworkUrls: group.artworkUrls,
        mbids: group.mbids,
      });
      continue;
    }
    existing.playcount += group.playcount;
    for (const [url, count] of group.artworkUrls) {
      existing.artworkUrls.set(url, (existing.artworkUrls.get(url) || 0) + count);
    }
    for (const mbid of group.mbids) existing.mbids.add(mbid);
  }

  return [...merged.values()].map((entry) => ({
    key: entry.key,
    name: entry.name,
    playcount: entry.playcount,
    artworkUrl: dominantArtwork(entry.artworkUrls),
    mbid: [...entry.mbids][0] || null,
  }));
}

function collectItems(listens, keyField, nameField, mbidField) {
  const groups = new Map();
  for (const listen of listens) {
    const key = listen[keyField];
    const name = String(listen[nameField] || '').trim();
    if (!key || !name) continue;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        playcount: 0,
        names: new Map(),
        artistNames: new Map(),
        artworkUrls: new Map(),
        mbids: new Set(),
      };
      groups.set(key, group);
    }
    group.playcount += 1;
    bumpName(group.names, name);
    bumpName(group.artistNames, listen.artist);
    bumpName(group.artworkUrls, listen.artworkUrl);
    if (listen[mbidField]) group.mbids.add(String(listen[mbidField]));
  }

  return [...groups.values()].map((group) => ({
    key: group.key,
    name: dominantName(group.names),
    artist: dominantName(group.artistNames),
    playcount: group.playcount,
    artworkUrl: dominantArtwork(group.artworkUrls),
    mbid: [...group.mbids][0] || null,
  }));
}

export function collectAlbums(listens) {
  return collectItems(listens, 'albumKey', 'album', 'albumMbid');
}

export function collectTracks(listens) {
  return collectItems(listens, 'trackKey', 'track', 'trackMbid');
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

/** Heaviest tag first; ties stay alphabetical so the list is stable. */
export function sortTags(tags) {
  return (Array.isArray(tags) ? tags : [])
    .map((tag) => ({ ...tag, name: String(tag?.name || '').trim(), count: Number(tag?.count) || 0 }))
    .filter((tag) => tag.name && tag.count > 0)
    .sort(
      (left, right) =>
        right.count - left.count || left.name.localeCompare(right.name, 'en')
    );
}

export function buildTags(topTags, limit = 24) {
  const entries = sortTags(topTags).slice(0, limit);

  const peak = entries.reduce((max, tag) => Math.max(max, tag.count), 0);
  // Plain rank order: the page lists the tags top-down, heaviest first.
  return entries.map((tag) => ({ ...tag, weight: peak ? tag.count / peak : 0 }));
}

/** Running total of plays across a dense per-day series. */
export function buildCumulative(perDay) {
  let total = 0;
  return (Array.isArray(perDay) ? perDay : []).map((day) => {
    total += day.count;
    return { date: day.date, count: day.count, cumulative: total };
  });
}

/** Monday-first 7×24 matrix; `level` is the 0–4 bucket used by the heat grid. */
export function hourWeekdayMatrix(listens) {
  const counts = Array.from({ length: DAYS_PER_WEEK }, () => new Array(HOURS_PER_DAY).fill(0));
  for (const listen of listens) {
    const date = new Date(listen.listenedAt);
    const row = (date.getDay() + 6) % 7;
    counts[row][date.getHours()] += 1;
  }
  const peak = counts.reduce((max, row) => Math.max(max, ...row), 0);
  const cells = [];
  for (let row = 0; row < counts.length; row += 1) {
    for (let hour = 0; hour < HOURS_PER_DAY; hour += 1) {
      const count = counts[row][hour];
      cells.push({
        weekday: WEEKDAY_ORDER[row],
        hour,
        count,
        level: count === 0 || peak === 0 ? 0 : Math.min(4, Math.ceil((count / peak) * 4)),
      });
    }
  }
  return {
    peak,
    rows: WEEKDAY_ORDER.map((weekday) => ({
      weekday,
      label: WEEKDAY_LABELS[weekday],
      short: WEEKDAY_LABELS[weekday].slice(0, 3),
    })),
    cells,
  };
}

/** Busiest and quietest day that actually had a play. */
export function bestWorstDay(perDay) {
  const active = (Array.isArray(perDay) ? perDay : []).filter((day) => day.count > 0);
  if (!active.length) return { best: null, worst: null };
  return {
    best: active.reduce((best, day) => (day.count > best.count ? day : best), active[0]),
    worst: active.reduce((worst, day) => (day.count < worst.count ? day : worst), active[0]),
  };
}

/** Share of all plays held by the first `count` artists, clamped to 0…1. */
export function concentrationShare(topArtists, total, count = 5) {
  if (!total) return 0;
  const top = (topArtists || [])
    .slice(0, count)
    .reduce((sum, artist) => sum + (artist.playcount || 0), 0);
  return Math.max(0, Math.min(1, top / total));
}

function monthKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Dense month buckets with plays and estimated listening time. */
export function monthlyBuckets(listens) {
  const buckets = new Map();
  for (const listen of listens) {
    const date = new Date(listen.listenedAt);
    const key = monthKey(date);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        label: `${MONTH_LABELS[date.getMonth()]} ${date.getFullYear()}`,
        count: 0,
        listens: [],
      };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    bucket.listens.push(listen);
  }
  return [...buckets.values()]
    .sort((left, right) => left.key.localeCompare(right.key))
    .map((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      count: bucket.count,
      listeningMs: estimateListeningTime(bucket.listens).totalMs,
    }));
}

/** Dense twelve-month series for a whole-year view. */
export function yearMonthSeries(year, monthly) {
  const byKey = new Map((Array.isArray(monthly) ? monthly : []).map((month) => [month.key, month]));
  return MONTH_LABELS.map((label, index) => {
    const key = `${year}-${pad(index + 1)}`;
    const bucket = byKey.get(key);
    return {
      key,
      month: index + 1,
      label,
      count: bucket?.count || 0,
      listeningMs: bucket?.listeningMs || 0,
    };
  });
}

function isoWeekKey(date) {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc - yearStart) / MS_PER_MINUTE / 60 / 24 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${pad(week)}`;
}

/** Week with the most plays, keyed by ISO week. */
export function busiestWeek(listens) {
  const counts = new Map();
  for (const listen of listens) {
    const key = isoWeekKey(new Date(listen.listenedAt));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let best = null;
  for (const [key, plays] of counts) {
    if (!best || plays > best.plays) best = { key, plays };
  }
  return best;
}

/**
 * Per-artist tags (from the adapter) turned into a month-by-month series for the
 * year view. Missing tag data returns null instead of inventing a list.
 */
export function buildGenreEvolution({ listens = [], artistTags = [], months = [], limit = 6 } = {}) {
  if (!Array.isArray(artistTags) || artistTags.length === 0) return null;
  const tagByArtist = new Map();
  for (const entry of artistTags) {
    const key = normalizeName(entry.name);
    if (!key) continue;
    // Tags arrive as names or `{ name, weight }`; the weight only ranks them.
    const weights = new Map();
    for (const tag of Array.isArray(entry.tags) ? entry.tags : []) {
      const name = typeof tag === 'string' ? tag.trim() : String(tag?.name ?? '').trim();
      if (!name) continue;
      const weight = typeof tag === 'string' ? 1 : Number(tag?.weight) || 1;
      weights.set(name, Math.max(weights.get(name) || 0, weight));
    }
    tagByArtist.set(key, weights);
  }
  if (tagByArtist.size === 0) return null;

  const byMonth = new Map();
  const totals = new Map();
  for (const listen of listens) {
    const tags = tagByArtist.get(normalizeName(listen.artist));
    if (!tags || tags.size === 0) continue;
    const key = monthKey(new Date(listen.listenedAt));
    let bucket = byMonth.get(key);
    if (!bucket) {
      bucket = new Map();
      byMonth.set(key, bucket);
    }
    for (const [tag, weight] of tags) {
      // The table counts plays; the tag's strength only decides the ranking.
      bucket.set(tag, (bucket.get(tag) || 0) + 1);
      totals.set(tag, (totals.get(tag) || 0) + weight);
    }
  }

  const tags = [...totals.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([name]) => name);
  if (tags.length === 0) return null;

  return {
    tags,
    months: (months.length ? months : [...byMonth.keys()].sort().map((key) => ({ key, label: key }))).map(
      (month) => ({
        key: month.key,
        label: month.label,
        values: tags.map((tag) => ({ name: tag, count: byMonth.get(month.key)?.get(tag) || 0 })),
      })
    ),
  };
}

/** Artists in the current range that do not appear in the previous range. */
export function findNewArtists(currentArtists, previousListens, limit = 10) {
  const seen = new Set(
    (Array.isArray(previousListens) ? previousListens : [])
      .map((listen) => normalizeName(listen.artist))
      .filter(Boolean)
  );
  return (currentArtists || [])
    .filter((artist) => !seen.has(normalizeName(artist.name)))
    .slice(0, limit);
}

function metricDelta(current, previous) {
  const delta = current - previous;
  const percent = previous > 0 ? (current - previous) / previous : null;
  return { current, previous, delta, percent };
}

/** Side-by-side metrics for the selected range and the one before it. */
export function buildComparison(current, previous, { label = 'Previous period' } = {}) {
  const currentTotals = current?.totals || {};
  const previousTotals = previous?.totals || {};
  const listening = currentTotals.listeningTime?.totalMs || 0;
  const previousListening = previousTotals.listeningTime?.totalMs || 0;

  return {
    available: Boolean(previous),
    label,
    metrics: [
      { key: 'scrobbles', label: 'Scrobbles', ...metricDelta(currentTotals.scrobbles || 0, previousTotals.scrobbles || 0) },
      { key: 'artists', label: 'Artists', ...metricDelta(currentTotals.artists || 0, previousTotals.artists || 0) },
      { key: 'albums', label: 'Albums', ...metricDelta(currentTotals.albums || 0, previousTotals.albums || 0) },
      { key: 'tracks', label: 'Tracks', ...metricDelta(currentTotals.tracks || 0, previousTotals.tracks || 0) },
      { key: 'listening', label: 'Listening time', ...metricDelta(listening, previousListening) },
      {
        key: 'activeDays',
        label: 'Active days',
        ...metricDelta(current?.range?.activeDays || 0, previous?.range?.activeDays || 0),
      },
    ],
  };
}

/**
 * Top-N rows plus an "other" slice, for a share donut. Shares are of `total`
 * (all plays), not of the rows shown, so the donut is honest when the top list
 * is shorter than the catalogue.
 */
export function buildShareSegments(rows, total, { limit = 5, otherLabel = 'Other' } = {}) {
  const catalogue = Number(total) || 0;
  const entries = (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      key: String(row?.key ?? row?.name ?? ''),
      label: String(row?.name ?? ''),
      count: Number(row?.playcount) || 0,
    }))
    .filter((row) => row.label && row.count > 0)
    .slice(0, Math.max(1, limit));

  const shown = entries.reduce((sum, row) => sum + row.count, 0);
  const otherCount = Math.max(0, catalogue - shown);

  return {
    total: catalogue,
    segments: entries.map((row) => ({
      ...row,
      share: catalogue ? row.count / catalogue : 0,
    })),
    other: otherCount
      ? { key: 'other', label: otherLabel, count: otherCount, share: otherCount / catalogue }
      : null,
  };
}

function worstAspect(row, side, area) {
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (area * area), (area * area) / (side * side * min));
}

/**
 * Squarified treemap rectangles in a 0…width / 0…height box. Values are the
 * play counts; `total` is the number of plays in the whole catalogue so the
 * remaining plays become an "Other" tile. The rectangles keep their order and
 * the last row fills the remaining space. Used by `/stats` for the artist and
 * album share treemaps.
 */
export function buildTreemap(
  rows,
  { limit = 8, width = 100, height = 100, total: catalogueTotal = null, otherLabel = 'Other' } = {}
) {
  const entries = (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      key: String(row?.key ?? row?.name ?? ''),
      label: String(row?.name ?? ''),
      value: Number(row?.playcount) || 0,
      artwork: String(row?.artworkUrl ?? '') || null,
    }))
    .filter((row) => row.label && row.value > 0)
    .slice(0, Math.max(1, limit));

  const shown = entries.reduce((sum, row) => sum + row.value, 0);
  const requestedTotal = Number(catalogueTotal);
  const total =
    Number.isFinite(requestedTotal) && requestedTotal > shown ? requestedTotal : shown;
  if (!entries.length || !total) return { items: [], total: 0 };

  const tiles = entries.map((row) => ({ ...row, isOther: false }));
  const other = total - shown;
  if (other > 0) {
    tiles.push({ key: 'other', label: otherLabel, value: other, artwork: null, isOther: true });
  }

  const scale = (width * height) / total;
  const queue = tiles.map((row) => ({ ...row, area: row.value * scale }));
  const free = { x: 0, y: 0, w: width, h: height };
  const items = [];

  while (queue.length) {
    const side = Math.min(free.w, free.h);
    const row = [];
    let rowArea = 0;
    let worst = Infinity;

    while (queue.length) {
      const candidateArea = rowArea + queue[0].area;
      const candidate = [...row.map((item) => item.area), queue[0].area];
      const score = worstAspect(candidate, side, candidateArea);
      if (score > worst) break;
      row.push(queue.shift());
      rowArea = candidateArea;
      worst = score;
    }

    if (free.w >= free.h) {
      const columnWidth = rowArea / side;
      let y = free.y;
      for (const item of row) {
        const itemHeight = item.area / columnWidth;
        items.push({
          key: item.key,
          label: item.label,
          value: item.value,
          artwork: item.artwork,
          isOther: item.isOther,
          share: item.value / total,
          x: free.x,
          y,
          w: columnWidth,
          h: itemHeight,
        });
        y += itemHeight;
      }
      free.x += columnWidth;
      free.w -= columnWidth;
    } else {
      const rowHeight = rowArea / side;
      let x = free.x;
      for (const item of row) {
        const itemWidth = item.area / rowHeight;
        items.push({
          key: item.key,
          label: item.label,
          value: item.value,
          artwork: item.artwork,
          isOther: item.isOther,
          share: item.value / total,
          x,
          y: free.y,
          w: itemWidth,
          h: rowHeight,
        });
        x += itemWidth;
      }
      free.y += rowHeight;
      free.h -= rowHeight;
    }
  }

  return { items, total };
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
  const { best: busiestDay, worst: quietestDay } = bestWorstDay(perDay);
  const tags = buildTags(report?.topTags);
  const months = monthlyBuckets(listens);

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
      busiestDay,
      quietestDay,
      averagePerDay: perDay.length ? total / perDay.length : 0,
    },
    totals: {
      scrobbles: total,
      artists: artists.length,
      albums: albums.length,
      tracks: tracks.length,
      listeningTime: estimateListeningTime(listens),
      concentration: concentrationShare(artists, total),
    },
    topArtists: rank(artists, total),
    topAlbums: rank(albums, total),
    topTracks: rank(tracks, total),
    perDay,
    cumulative: buildCumulative(perDay),
    hours,
    weekdays,
    hourWeekday: hourWeekdayMatrix(listens),
    months,
    busiestWeek: busiestWeek(listens),
    tags,
    tagBars: [...tags].sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, 'en')),
  };
}
