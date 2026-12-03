import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  SPARSE_SCROBBLE_LIMIT,
  UNKNOWN_TRACK_MINUTES,
  buildPerDay,
  buildStatsView,
  buildTags,
  bucketHours,
  bucketWeekdays,
  collectArtists,
  estimateListeningTime,
  formatListeningTime,
  formatPercent,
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
    album,
    albumKey: `${artistKey}|||${album}`,
    track,
    trackKey: `${artistKey}|||${track}`,
    durationMs: overrides.durationMs ?? null,
    artworkUrl: null,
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

  it('orders the cloud centre-out instead of by count', () => {
    const tags = buildTags([
      { name: 'dream pop', count: 50 },
      { name: 'shoegaze', count: 40 },
      { name: 'ambient', count: 30 },
      { name: 'indie', count: 20 },
      { name: 'folk', count: 10 },
    ]);

    assert.deepEqual(
      tags.map((tag) => tag.name),
      ['folk', 'ambient', 'dream pop', 'shoegaze', 'indie']
    );
    assert.equal(tags[2].weight, 1);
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
