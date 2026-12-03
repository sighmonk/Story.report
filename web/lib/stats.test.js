import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  SPARSE_SCROBBLE_LIMIT,
  UNKNOWN_TRACK_MINUTES,
  bestWorstDay,
  buildComparison,
  buildCumulative,
  buildGenreEvolution,
  buildHeatmapWeeks,
  buildPerDay,
  buildShareSegments,
  buildStatsView,
  buildTags,
  buildTreemap,
  bucketHours,
  bucketWeekdays,
  busiestWeek,
  collectAlbums,
  collectArtists,
  concentrationShare,
  estimateListeningTime,
  findNewArtists,
  formatListeningTime,
  formatPercent,
  hourWeekdayMatrix,
  monthlyBuckets,
  sortTags,
  yearMonthSeries,
} from './stats.js';

const FEBRUARY_FROM = Math.floor(new Date(2026, 1, 1, 0, 0, 0).getTime() / 1000);
const FEBRUARY_TO = Math.floor(new Date(2026, 1, 28, 23, 59, 59).getTime() / 1000);

function localTime(year, month, day, hour = 12, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

function listen(listenedAt, overrides = {}) {
  const artist = overrides.artist ?? 'Aphex Twin';
  const album = overrides.album ?? 'Selected Ambient Works';
  const track = overrides.track ?? 'Xtal';
  const artistKey = overrides.artistKey ?? artist.toLowerCase();

  return {
    listenedAt,
    artist,
    artistKey,
    artistMbids: overrides.artistMbids ?? [],
    album,
    albumKey: `${artistKey}|||${album}`,
    albumMbid: overrides.albumMbid ?? null,
    track,
    trackKey: `${artistKey}|||${track}`,
    trackMbid: overrides.trackMbid ?? null,
    durationMs: overrides.durationMs ?? null,
    artworkUrl: overrides.artworkUrl ?? null,
  };
}

function makeReport({ listens = [], topTags = [], from = FEBRUARY_FROM, to = FEBRUARY_TO } = {}) {
  return {
    generatedAt: '2026-03-01T08:00:00.000Z',
    source: 'listenbrainz',
    userInfo: { username: 'tester', totalListens: 1234 },
    monthRange: { from, to, label: '01 Feb 2026 - 28 Feb 2026' },
    listens,
    topTags,
  };
}

describe('buildShareSegments', () => {
  const rows = [
    { key: 'a', name: 'A', playcount: 50 },
    { key: 'b', name: 'B', playcount: 30 },
    { key: 'c', name: 'C', playcount: 10 },
    { key: 'd', name: 'D', playcount: 5 },
  ];

  it('takes the top N and folds the rest into one slice', () => {
    const result = buildShareSegments(rows, 100, { limit: 2 });
    assert.deepEqual(result.segments.map((segment) => segment.label), ['A', 'B']);
    assert.equal(result.other.count, 20);
    assert.equal(result.other.share, 0.2);
    assert.equal(result.segments[0].share, 0.5);
  });

  it('keeps shares relative to all plays, not just the shown rows', () => {
    const result = buildShareSegments(rows, 200, { limit: 3 });
    assert.equal(result.segments[0].share, 0.25);
    assert.equal(result.other.count, 110);
  });

  it('omits the other slice when the rows already cover the total', () => {
    const result = buildShareSegments(rows, 95, { limit: 4 });
    assert.equal(result.other, null);
  });

  it('handles empty input', () => {
    assert.deepEqual(buildShareSegments(null, 0), { total: 0, segments: [], other: null });
  });
});

describe('buildTreemap', () => {
  const rows = [
    { key: 'a', name: 'A', playcount: 50 },
    { key: 'b', name: 'B', playcount: 30 },
    { key: 'c', name: 'C', playcount: 15 },
    { key: 'd', name: 'D', playcount: 5 },
  ];

  it('lays out one rectangle per row inside the box', () => {
    const { items } = buildTreemap(rows, { limit: 4 });
    assert.equal(items.length, 4);
    for (const item of items) {
      assert.ok(item.x >= 0 && item.y >= 0);
      assert.ok(item.x + item.w <= 100.000001);
      assert.ok(item.y + item.h <= 100.000001);
      assert.ok(item.w > 0 && item.h > 0);
    }
  });

  it('keeps the rectangle area proportional to the play count', () => {
    const { items, total } = buildTreemap(rows, { limit: 4 });
    assert.equal(total, 100);
    const scale = (100 * 100) / total;
    for (const item of items) {
      assert.ok(Math.abs(item.w * item.h - item.value * scale) < 0.000001);
    }
  });

  it('squarifies instead of stacking full-width rows', () => {
    const { items } = buildTreemap(rows, { limit: 4 });
    assert.ok(items[0].w < 100);
    assert.ok(items[0].h > items[0].w);
    assert.ok(items.some((item) => item.w < 99 && item.h < 99));
  });

  it('carries the artwork url of each row for the tile background', () => {
    const { items } = buildTreemap(
      [
        { key: 'a', name: 'A', playcount: 5, artworkUrl: 'assets/a.jpg' },
        { key: 'b', name: 'B', playcount: 3 },
      ],
      { limit: 2 }
    );
    assert.equal(items[0].artwork, 'assets/a.jpg');
    assert.equal(items[1].artwork, null);
  });

  it('limits the rows and handles empty input', () => {
    const { items } = buildTreemap(rows, { limit: 2 });
    assert.deepEqual(items.map((item) => item.key), ['a', 'b']);
    assert.deepEqual(buildTreemap([], {}), { items: [], total: 0 });
  });

  it('appends an Other tile for plays outside the drawn rows', () => {
    const { items, total } = buildTreemap(rows, {
      limit: 2,
      total: 200,
      otherLabel: 'Other artists',
    });
    assert.equal(total, 200);
    assert.deepEqual(items.map((item) => item.key), ['a', 'b', 'other']);
    assert.deepEqual(
      items.map((item) => [item.label, item.value, item.isOther]),
      [
        ['A', 50, false],
        ['B', 30, false],
        ['Other artists', 120, true],
      ]
    );
    assert.equal(items[2].artwork, null);
    const shares = items.reduce((sum, item) => sum + item.share, 0);
    assert.ok(Math.abs(shares - 1) < 1e-9, 'shares add up to all plays');
    assert.equal(items[0].share, 0.25);
  });

  it('keeps every share relative to the whole catalogue', () => {
    const { items } = buildTreemap(rows, { limit: 3, total: 200 });
    for (const item of items) {
      assert.equal(item.share, item.value / 200);
    }
  });

  it('omits the Other tile when the rows already cover the catalogue', () => {
    const covered = buildTreemap(rows, { limit: 4, total: 100 });
    assert.equal(covered.items.length, 4);
    assert.equal(covered.items.some((item) => item.isOther), false);

    const smaller = buildTreemap(rows, { limit: 4, total: 40 });
    assert.equal(smaller.total, 100);
    assert.equal(smaller.items.some((item) => item.isOther), false);
  });
});

describe('buildPerDay', () => {
  it('returns one zero-filled entry per calendar day of the range', () => {
    const listens = [listen(localTime(2026, 2, 3, 9)), listen(localTime(2026, 2, 3, 21))];
    const days = buildPerDay(FEBRUARY_FROM * 1000, FEBRUARY_TO * 1000, listens);

    assert.equal(days.length, 28);
    assert.equal(days[0].date, '2026-02-01');
    assert.equal(days[27].date, '2026-02-28');
    assert.deepEqual(
      days.map((day) => day.count),
      [0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    );
    assert.equal(days[2].level, 4);
    assert.equal(days[0].level, 0);
  });

  it('keeps the array dense when nothing was played', () => {
    const days = buildPerDay(FEBRUARY_FROM * 1000, FEBRUARY_TO * 1000, []);

    assert.equal(days.length, 28);
    assert.ok(days.every((day) => day.count === 0 && day.level === 0));
  });

  it('is empty without a usable range', () => {
    assert.deepEqual(buildPerDay(null, null, [listen(localTime(2026, 2, 3))]), []);
  });
});

describe('buildHeatmapWeeks', () => {
  it('draws one column per Monday-first week and pads the edges', () => {
    // 1 February 2026 is a Sunday and 28 February is a Saturday.
    const days = buildPerDay(FEBRUARY_FROM * 1000, FEBRUARY_TO * 1000, []);
    const { weeks, weekdays } = buildHeatmapWeeks(days);

    assert.equal(weeks.length, 5);
    assert.deepEqual(
      weekdays.map((day) => day.label),
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    );
    assert.ok(weeks[0].days.slice(0, 6).every((day) => day === null));
    assert.equal(weeks[0].days[6].date, '2026-02-01');
    assert.equal(weeks.at(-1).days.filter(Boolean).length, 6);

    for (const week of weeks) {
      week.days.forEach((day, index) => {
        if (day) assert.equal((day.weekday + 6) % 7, index);
      });
    }
    assert.equal(
      weeks.reduce((sum, week) => sum + week.days.filter(Boolean).length, 0),
      28
    );
  });

  it('labels the week that starts a new month', () => {
    const from = Math.floor(new Date(2026, 1, 1, 0, 0, 0).getTime() / 1000);
    const to = Math.floor(new Date(2026, 2, 31, 23, 59, 59).getTime() / 1000);
    const { weeks } = buildHeatmapWeeks(buildPerDay(from * 1000, to * 1000, []));

    assert.deepEqual(weeks.map((week) => week.label).filter(Boolean), ['Feb', 'Mar']);
    assert.ok(
      weeks.find((week) => week.label === 'Mar')?.days.some((day) => day?.date === '2026-03-01')
    );
  });

  it('handles an empty series', () => {
    assert.deepEqual(buildHeatmapWeeks([]).weeks, []);
    assert.equal(buildHeatmapWeeks([]).weekdays.length, 7);
    assert.deepEqual(buildHeatmapWeeks(null).weeks, []);
  });
});

describe('bucketHours', () => {
  it('buckets by local hour across midnight', () => {
    const listens = [listen(localTime(2026, 2, 1, 23, 30)), listen(localTime(2026, 2, 2, 0, 30))];
    const hours = bucketHours(listens);

    assert.equal(hours.length, 24);
    assert.equal(hours[23].count, 1);
    assert.equal(hours[0].count, 1);
    assert.equal(hours[0].share, 0.5);
    assert.equal(hours[12].count, 0);
    assert.equal(hours[0].label, '00:00');
  });
});

describe('bucketWeekdays', () => {
  it('buckets a Sunday night and a Monday morning separately, Monday first', () => {
    // 1 February 2026 is a Sunday.
    const listens = [listen(localTime(2026, 2, 1, 23, 30)), listen(localTime(2026, 2, 2, 0, 30))];
    const weekdays = bucketWeekdays(listens);

    assert.equal(weekdays.length, 7);
    assert.equal(weekdays[0].label, 'Monday');
    assert.equal(weekdays[0].count, 1);
    assert.equal(weekdays[6].label, 'Sunday');
    assert.equal(weekdays[6].count, 1);
    assert.equal(weekdays[0].share, 0.5);
    assert.equal(weekdays[0].short, 'Mon');
  });
});

describe('estimateListeningTime', () => {
  it('adds the documented average for listens without a duration', () => {
    const estimate = estimateListeningTime([
      listen(localTime(2026, 2, 1), { durationMs: 240000 }),
      listen(localTime(2026, 2, 2), { durationMs: null }),
    ]);

    assert.equal(estimate.knownMs, 240000);
    assert.equal(estimate.unknownListens, 1);
    assert.equal(estimate.estimatedMs, UNKNOWN_TRACK_MINUTES * 60000);
    assert.equal(estimate.totalMs, 240000 + UNKNOWN_TRACK_MINUTES * 60000);
    assert.equal(estimate.estimatedShare, 210000 / 450000);
    assert.equal(formatListeningTime(estimate.totalMs), '8 min');
  });

  it('reports no estimated part when every listen has a duration', () => {
    const estimate = estimateListeningTime([
      listen(localTime(2026, 2, 1), { durationMs: 180000 }),
      listen(localTime(2026, 2, 2), { durationMs: 180000 }),
    ]);

    assert.equal(estimate.estimatedMs, 0);
    assert.equal(estimate.estimatedShare, 0);
    assert.equal(formatListeningTime(estimate.totalMs), '6 min');
  });

  it('formats hours and minutes', () => {
    assert.equal(formatListeningTime(90 * 60000), '1 h 30 min');
    assert.equal(formatListeningTime(120 * 60000), '2 h');
    assert.equal(formatListeningTime(0), '0 min');
  });
});

describe('buildStatsView range', () => {
  it('reports local calendar dates so a URL range can match the cached report', () => {
    const view = buildStatsView(makeReport({ listens: [listen(localTime(2026, 2, 14))] }));
    assert.equal(view.range.from, '2026-02-01');
    assert.equal(view.range.to, '2026-02-28');
  });

  it('reads listens whose provider timestamp is in seconds', () => {
    // A report.json fetched from ListenBrainz/Last.fm stored `listenedAt` in
    // seconds, which filtered every listen out of the window and zeroed the page.
    const view = buildStatsView(
      makeReport({
        listens: [
          listen(Math.floor(localTime(2026, 2, 3, 9) / 1000)),
          listen(Math.floor(localTime(2026, 2, 3, 21) / 1000)),
        ],
      })
    );

    assert.equal(view.totals.scrobbles, 2);
    assert.equal(view.perDay.find((day) => day.date === '2026-02-03').count, 2);
    assert.equal(view.hours[9].count, 1);
    assert.equal(view.hours[21].count, 1);
  });
});

describe('buildStatsView shares', () => {
  it('computes playcount shares against every listen in the range', () => {
    const listens = [
      listen(localTime(2026, 2, 1), { artist: 'Aphex Twin' }),
      listen(localTime(2026, 2, 2), { artist: 'Aphex Twin' }),
      listen(localTime(2026, 2, 3), { artist: 'Aphex Twin' }),
      listen(localTime(2026, 2, 4), { artist: 'Boards of Canada' }),
    ];
    const view = buildStatsView(makeReport({ listens }));

    assert.equal(view.totals.scrobbles, 4);
    assert.equal(view.totals.artists, 2);
    assert.equal(view.topArtists[0].name, 'Aphex Twin');
    assert.equal(view.topArtists[0].playcount, 3);
    assert.equal(view.topArtists[0].rank, 1);
    assert.equal(view.topArtists[0].share, 0.75);
    assert.equal(formatPercent(view.topArtists[0].share), '75%');
    assert.equal(view.topArtists[1].share, 0.25);
    assert.equal(formatPercent(0.0234), '2.3%');
    assert.equal(formatPercent(0.0004), '<0.1%');
    assert.equal(formatPercent(0), '0%');
  });

  it('merges the same artist arriving under two keys', () => {
    const listens = [
      listen(localTime(2026, 2, 1), { artist: 'Boards of Canada', artistKey: 'mbid-1' }),
      listen(localTime(2026, 2, 2), { artist: 'Boards of Canada', artistKey: 'mbid-1' }),
      listen(localTime(2026, 2, 3), { artist: 'boards of canada', artistKey: 'boards of canada' }),
    ];
    const artists = collectArtists(listens);

    assert.equal(artists.length, 1);
    assert.equal(artists[0].playcount, 3);
  });

  it('ranks albums and tracks by playcount with a deterministic tie-break', () => {
    const listens = [
      listen(localTime(2026, 2, 1), { album: 'Beta', track: 'Second' }),
      listen(localTime(2026, 2, 2), { album: 'Alpha', track: 'First' }),
      listen(localTime(2026, 2, 3), { album: 'Alpha', track: 'First' }),
    ];
    const view = buildStatsView(makeReport({ listens }));

    assert.deepEqual(
      view.topAlbums.map((album) => [album.name, album.playcount]),
      [
        ['Alpha', 2],
        ['Beta', 1],
      ]
    );
    assert.equal(view.topAlbums[0].artist, 'Aphex Twin');
    assert.equal(view.topTracks[0].name, 'First');
    assert.equal(view.topTracks[0].share, 2 / 3);
  });

  it('ignores listens outside the report range', () => {
    const listens = [
      listen(localTime(2026, 1, 20), { artist: 'Outside' }),
      listen(localTime(2026, 2, 10), { artist: 'Inside' }),
    ];
    const view = buildStatsView(makeReport({ listens }));

    assert.equal(view.totals.scrobbles, 1);
    assert.equal(view.topArtists[0].name, 'Inside');
    assert.equal(view.range.activeDays, 1);
  });
});

describe('buildStatsView states', () => {
  it('flags a sparse month', () => {
    const listens = Array.from({ length: SPARSE_SCROBBLE_LIMIT - 1 }, (_, index) =>
      listen(localTime(2026, 2, 1 + (index % 28), 10 + (index % 12)), { track: `Track ${index}` })
    );
    const sparse = buildStatsView(makeReport({ listens }));
    assert.equal(sparse.hasData, true);
    assert.equal(sparse.sparse, true);

    const dense = buildStatsView(
      makeReport({ listens: [...listens, listen(localTime(2026, 2, 5), { track: 'Extra' })] })
    );
    assert.equal(dense.sparse, false);
  });

  it('returns the full shape for a missing report', () => {
    const view = buildStatsView(null);

    assert.equal(view.hasData, false);
    assert.equal(view.sparse, false);
    assert.equal(view.totals.scrobbles, 0);
    assert.deepEqual(view.topArtists, []);
    assert.deepEqual(view.topAlbums, []);
    assert.deepEqual(view.topTracks, []);
    assert.deepEqual(view.tags, []);
    assert.equal(view.hours.length, 24);
    assert.equal(view.weekdays.length, 7);
    assert.deepEqual(view.perDay, []);
    assert.equal(view.range.busiestDay, null);
  });

  it('summarises a small month end to end', () => {
    const listens = [
      listen(localTime(2026, 2, 14, 8), { durationMs: 200000, track: 'A' }),
      listen(localTime(2026, 2, 14, 9), { track: 'B' }),
      listen(localTime(2026, 2, 20, 22), { track: 'C' }),
    ];
    const view = buildStatsView(makeReport({ listens, topTags: [{ name: 'ambient', count: 9 }] }));

    assert.equal(view.hasData, true);
    assert.equal(view.totals.scrobbles, 3);
    assert.equal(view.totals.tracks, 3);
    assert.equal(view.range.days, 28);
    assert.equal(view.range.activeDays, 2);
    assert.equal(view.range.busiestDay.date, '2026-02-14');
    assert.equal(view.range.busiestDay.count, 2);
    assert.equal(view.range.averagePerDay, 3 / 28);
    assert.equal(view.totals.listeningTime.unknownListens, 2);
    assert.equal(view.tags[0].weight, 1);
  });
});

describe('buildTags', () => {
  it('normalises weights, drops empty tags and caps the list', () => {
    const tags = buildTags([
      { name: 'ambient', count: 4 },
      { name: 'idm', count: 2 },
      { name: 'broken', count: 0 },
      { name: '  ', count: 7 },
    ]);

    assert.deepEqual(
      tags.map((tag) => [tag.name, tag.count, tag.weight]),
      [
        ['ambient', 4, 1],
        ['idm', 2, 0.5],
      ]
    );
    assert.equal(buildTags([]).length, 0);
    assert.equal(buildTags(null).length, 0);
  });

  it('keeps the ranking, heaviest word first', () => {
    const tags = buildTags([
      { name: 'dream pop', count: 50 },
      { name: 'shoegaze', count: 40 },
      { name: 'ambient', count: 30 },
      { name: 'indie', count: 20 },
      { name: 'folk', count: 10 },
    ]);

    assert.deepEqual(
      tags.map((tag) => tag.name),
      ['dream pop', 'shoegaze', 'ambient', 'indie', 'folk']
    );
    assert.equal(tags[0].weight, 1);
    assert.equal(tags[4].weight, 0.2);
    assert.deepEqual(
      buildTags([
        { name: 'ambient', count: 4 },
        { name: 'idm', count: 2 },
      ]).map((tag) => [tag.weight, tag.name]),
      [
        [1, 'ambient'],
        [0.5, 'idm'],
      ]
    );
  });
});

describe('sortTags', () => {
  it('orders the heaviest tag first even when the stored list is unsorted', () => {
    const stored = [
      { name: 'pop', count: 449, weight: 1 },
      { name: 'hip hop', count: 1249, weight: 1 },
      { name: 'acid jazz', count: 873, weight: 1 },
    ];

    assert.deepEqual(
      sortTags(stored).map((tag) => tag.name),
      ['hip hop', 'acid jazz', 'pop']
    );
    assert.equal(stored[0].name, 'pop', 'the input list is not mutated');
  });

  it('breaks ties alphabetically and drops empty or count-less tags', () => {
    assert.deepEqual(
      sortTags([
        { name: 'zeta', count: 5 },
        { name: 'alpha', count: 5 },
        { name: 'broken', count: 0 },
        { name: '  ', count: 9 },
        null,
      ]).map((tag) => tag.name),
      ['alpha', 'zeta']
    );
    assert.deepEqual(sortTags(null), []);
  });
});

describe('richer analytics helpers', () => {
  it('keeps the dominant artwork and MBID on artist rows', () => {
    const listens = [
      listen(localTime(2026, 11, 1, 9), { artistMbids: ['mbid-1'], artworkUrl: 'https://img/1.jpg' }),
      listen(localTime(2026, 11, 2, 9), { artistMbids: ['mbid-1'], artworkUrl: 'https://img/1.jpg' }),
      listen(localTime(2026, 11, 3, 9), { artworkUrl: 'https://img/2.jpg' }),
    ];
    const [artist] = collectArtists(listens);
    assert.equal(artist.mbid, 'mbid-1');
    assert.equal(artist.artworkUrl, 'https://img/1.jpg');
    const [album] = collectAlbums([
      listen(localTime(2026, 11, 1, 9), { albumMbid: 'release-1', artworkUrl: 'https://img/cover.jpg' }),
    ]);
    assert.equal(album.mbid, 'release-1');
    assert.equal(album.artworkUrl, 'https://img/cover.jpg');
  });

  it('runs a cumulative total over the dense day series', () => {
    const perDay = [
      { date: '2026-11-01', count: 3 },
      { date: '2026-11-02', count: 0 },
      { date: '2026-11-03', count: 2 },
    ];
    assert.deepEqual(buildCumulative(perDay), [
      { date: '2026-11-01', count: 3, cumulative: 3 },
      { date: '2026-11-02', count: 0, cumulative: 3 },
      { date: '2026-11-03', count: 2, cumulative: 5 },
    ]);
  });

  it('buckets the hour-by-weekday matrix Monday first', () => {
    const monday = localTime(2026, 11, 2, 10);
    const tuesday = localTime(2026, 11, 3, 11);
    const matrix = hourWeekdayMatrix([
      listen(monday),
      listen(monday + 30 * 60 * 1000),
      listen(tuesday),
    ]);
    assert.equal(matrix.rows[0].short, 'Mon');
    const mondayTen = matrix.cells.find((cell) => cell.weekday === 1 && cell.hour === 10);
    assert.equal(mondayTen.count, 2);
    const tuesdayEleven = matrix.cells.find((cell) => cell.weekday === 2 && cell.hour === 11);
    assert.equal(tuesdayEleven.count, 1);
    assert.ok(matrix.peak >= 2);
  });

  it('finds the busiest and quietest active day', () => {
    const { best, worst } = bestWorstDay([
      { date: '2026-11-01', count: 0 },
      { date: '2026-11-02', count: 2 },
      { date: '2026-11-03', count: 7 },
    ]);
    assert.equal(best.date, '2026-11-03');
    assert.equal(worst.date, '2026-11-02');
    assert.deepEqual(bestWorstDay([]), { best: null, worst: null });
  });

  it('computes the top-5 concentration within 0…1', () => {
    assert.equal(concentrationShare([{ playcount: 5 }, { playcount: 3 }], 10), 0.8);
    assert.equal(concentrationShare([{ playcount: 15 }], 10), 1);
    assert.equal(concentrationShare([], 0), 0);
  });

  it('builds month buckets with estimated listening time', () => {
    const months = monthlyBuckets([
      listen(localTime(2026, 10, 31, 23), { durationMs: 60000 }),
      listen(localTime(2026, 11, 1, 9)),
      listen(localTime(2026, 11, 2, 9), { durationMs: 120000 }),
    ]);
    assert.deepEqual(months.map((month) => [month.key, month.count]), [
      ['2026-10', 1],
      ['2026-11', 2],
    ]);
    assert.equal(months[0].listeningMs, 60000);
    assert.equal(months[1].listeningMs, 120000 + 3.5 * 60 * 1000);
  });

  it('builds a dense twelve-month series for a year', () => {
    const monthly = monthlyBuckets([
      listen(localTime(2026, 2, 1, 9), { durationMs: 60000 }),
      listen(localTime(2026, 11, 1, 9), { durationMs: 120000 }),
    ]);
    const series = yearMonthSeries(2026, monthly);
    assert.equal(series.length, 12);
    assert.deepEqual(
      series.map((month) => [month.label, month.count]),
      [
        ['Jan', 0],
        ['Feb', 1],
        ['Mar', 0],
        ['Apr', 0],
        ['May', 0],
        ['Jun', 0],
        ['Jul', 0],
        ['Aug', 0],
        ['Sep', 0],
        ['Oct', 0],
        ['Nov', 1],
        ['Dec', 0],
      ]
    );
    assert.equal(series[1].listeningMs, 60000);
    assert.equal(series[10].listeningMs, 120000);
  });

  it('finds the busiest ISO week', () => {
    const week = busiestWeek([
      listen(localTime(2026, 11, 2, 9)),
      listen(localTime(2026, 11, 3, 9)),
      listen(localTime(2026, 11, 10, 9)),
    ]);
    assert.equal(week.plays, 2);
    assert.match(week.key, /^\d{4}-W\d{2}$/);
  });

  it('turns per-artist tags into a monthly genre series', () => {
    const listens = [
      listen(localTime(2026, 10, 1, 9), { artist: 'A', artistKey: 'a' }),
      listen(localTime(2026, 11, 1, 9), { artist: 'A', artistKey: 'a' }),
      listen(localTime(2026, 11, 2, 9), { artist: 'B', artistKey: 'b' }),
    ];
    const months = monthlyBuckets(listens);
    const evolution = buildGenreEvolution({
      listens,
      months,
      artistTags: [
        { name: 'A', tags: ['ambient', 'idm'] },
        { name: 'B', tags: ['ambient'] },
      ],
      limit: 2,
    });
    assert.deepEqual(evolution.tags, ['ambient', 'idm']);
    assert.deepEqual(
      evolution.months.map((month) => [month.key, month.values.map((value) => value.count)]),
      [
        ['2026-10', [1, 1]],
        ['2026-11', [2, 1]],
      ]
    );
    assert.equal(buildGenreEvolution({ listens, artistTags: [] }), null);
  });

  it('ranks the monthly genres by the tag vote, not by tag order', () => {
    const listens = [
      listen(localTime(2026, 11, 1, 9), { artist: 'A', artistKey: 'a' }),
      listen(localTime(2026, 11, 2, 9), { artist: 'A', artistKey: 'a' }),
    ];
    const evolution = buildGenreEvolution({
      listens,
      artistTags: [
        {
          name: 'A',
          tags: [
            { name: 'disco', weight: 1 },
            { name: 'acid jazz', weight: 11 },
            { name: 'funk', weight: 6 },
          ],
        },
      ],
      limit: 2,
    });
    assert.deepEqual(evolution.tags, ['acid jazz', 'funk']);
    // The table still counts plays, so the values stay whole numbers.
    assert.deepEqual(evolution.months[0].values.map((value) => value.count), [2, 2]);
  });

  it('lists artists that are new against the previous range', () => {
    const current = collectArtists([
      listen(localTime(2026, 11, 1, 9), { artist: 'A', artistKey: 'a' }),
      listen(localTime(2026, 11, 2, 9), { artist: 'B', artistKey: 'b' }),
    ]);
    const fresh = findNewArtists(current, [
      listen(localTime(2026, 10, 1, 9), { artist: 'A', artistKey: 'a' }),
    ]);
    assert.deepEqual(fresh.map((artist) => artist.name), ['B']);
  });

  it('compares the selected range with the previous one', () => {
    const current = {
      totals: { scrobbles: 120, artists: 10, albums: 8, tracks: 30, listeningTime: { totalMs: 3600000 } },
      range: { activeDays: 12 },
    };
    const previous = {
      totals: { scrobbles: 100, artists: 10, albums: 5, tracks: 20, listeningTime: { totalMs: 1800000 } },
      range: { activeDays: 10 },
    };
    const comparison = buildComparison(current, previous);
    assert.equal(comparison.available, true);
    const scrobbles = comparison.metrics.find((metric) => metric.key === 'scrobbles');
    assert.deepEqual(
      [scrobbles.current, scrobbles.previous, scrobbles.delta, scrobbles.percent],
      [120, 100, 20, 0.2]
    );
    const artists = comparison.metrics.find((metric) => metric.key === 'artists');
    assert.equal(artists.percent, 0);
    assert.equal(buildComparison(current, null).available, false);
  });

  it('exposes the new fields on the whole view model', () => {
    const report = {
      monthRange: { from: FEBRUARY_FROM, to: FEBRUARY_TO },
      userInfo: { username: 'listener' },
      listens: [
        listen(localTime(2026, 2, 1, 9)),
        listen(localTime(2026, 2, 1, 10)),
        listen(localTime(2026, 2, 2, 10)),
      ],
      topTags: [{ name: 'ambient', count: 3 }],
    };
    const stats = buildStatsView(report);
    assert.equal(stats.range.busiestDay.date, '2026-02-01');
    assert.equal(stats.range.quietestDay.date, '2026-02-02');
    assert.equal(stats.cumulative.at(-1).cumulative, 3);
    assert.equal(stats.hourWeekday.cells.length, 7 * 24);
    assert.equal(stats.months.length, 1);
    assert.ok(stats.busiestWeek.plays >= 1);
    assert.ok(stats.totals.concentration > 0);
    assert.ok(stats.tagBars.length > 0);
  });
});
