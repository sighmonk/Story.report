import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildWrapped,
  busiestDay,
  busiestMonth,
  busiestWeek,
  concentration,
  dailyCounts,
  hourPeak,
  hourWeekdayCounts,
  longestStreak,
  monthlyBuckets,
  usableListens,
  weekdayPeak,
  yearRange,
} from './wrapped.js';

function listenAt(year, month, day, hour = 12) {
  return {
    listenedAt: new Date(year, month - 1, day, hour, 0).getTime(),
    artist: 'A',
    artistKey: 'a',
    album: 'B',
    albumKey: 'a|||b',
    track: 'C',
    trackKey: 'a|||c',
    durationMs: 180000,
  };
}

describe('yearRange', () => {
  it('spans the whole local calendar year', () => {
    const range = yearRange(2025);
    assert.equal(range.label, '2025');
    assert.equal(new Date(range.fromMs).getMonth(), 0);
    assert.equal(new Date(range.fromMs).getDate(), 1);
    assert.equal(new Date(range.toMs).getMonth(), 11);
    assert.equal(new Date(range.toMs).getDate(), 31);
  });

  it('rejects non-integers', () => {
    assert.throws(() => yearRange('soon'), /whole number/);
  });
});

describe('usableListens', () => {
  it('keeps only listens inside the range', () => {
    const { fromMs, toMs } = yearRange(2025);
    const inside = listenAt(2025, 5, 5);
    const before = listenAt(2024, 5, 5);
    const after = listenAt(2026, 1, 1);
    assert.deepEqual(
      usableListens([inside, before, after], fromMs, toMs).map((entry) => entry.listenedAt),
      [inside.listenedAt]
    );
  });
});

describe('monthlyBuckets', () => {
  it('creates twelve buckets in calendar order', () => {
    const months = monthlyBuckets([listenAt(2025, 1, 2), listenAt(2025, 3, 2), listenAt(2025, 3, 9)]);
    assert.equal(months.length, 12);
    assert.equal(months[0].count, 1);
    assert.equal(months[2].count, 2);
    assert.equal(months[11].count, 0);
    assert.deepEqual(busiestMonth(months), months[2]);
  });

  it('carries listening time and the number of different artists and albums per month', () => {
    const january = { ...listenAt(2025, 1, 2), artist: 'Röyksopp', artistKey: 'royksopp' };
    const januaryAgain = { ...listenAt(2025, 1, 8), artist: 'Royksopp', artistKey: 'royksopp-2' };
    const januaryOtherAlbum = {
      ...listenAt(2025, 1, 9),
      artist: 'Röyksopp',
      artistKey: 'royksopp',
      album: 'The Inevitable End',
      albumKey: 'royksopp|||the-inevitable-end',
    };
    const february = {
      ...listenAt(2025, 2, 3),
      artist: 'Björk',
      artistKey: 'bjork',
      durationMs: null,
    };

    const months = monthlyBuckets([january, januaryAgain, januaryOtherAlbum, february]);

    assert.equal(months[0].listeningMs, 540000);
    assert.equal(months[0].listeningEstimated, false);
    assert.equal(months[0].artists, 1);
    assert.equal(months[0].albums, 2);
    assert.equal(months[1].listeningEstimated, true);
    assert.equal(months[1].artists, 1);
    assert.equal(months[1].albums, 1);
    assert.equal(months[2].count, 0);
    assert.equal(months[2].listeningMs, 0);
    assert.equal(months[2].artists, 0);
    assert.equal(months[2].albums, 0);
  });
});

describe('busiestWeek', () => {
  it('groups Monday-first weeks and crosses a month boundary', () => {
    const listens = [
      listenAt(2025, 3, 31),
      listenAt(2025, 4, 1),
      listenAt(2025, 4, 2),
      listenAt(2025, 4, 14),
      listenAt(2025, 4, 15),
    ];

    const week = busiestWeek(listens);

    assert.equal(week.from, '2025-03-31');
    assert.equal(week.to, '2025-04-06');
    assert.equal(week.count, 3);
    assert.equal(week.label, '31 Mar 2025');
  });

  it('returns null without listens', () => {
    assert.equal(busiestWeek([]), null);
  });
});

describe('longestStreak', () => {
  it('finds the longest run of consecutive days', () => {
    const listens = [
      listenAt(2025, 2, 1),
      listenAt(2025, 2, 2),
      listenAt(2025, 2, 3),
      listenAt(2025, 2, 10),
      listenAt(2025, 2, 11),
    ];
    assert.deepEqual(longestStreak(listens), { days: 3, from: '2025-02-01', to: '2025-02-03' });
  });

  it('handles a single play and an empty list', () => {
    assert.deepEqual(longestStreak([listenAt(2025, 5, 5)]), {
      days: 1,
      from: '2025-05-05',
      to: '2025-05-05',
    });
    assert.deepEqual(longestStreak([]), { days: 0, from: null, to: null });
  });

  it('continues a streak across a month boundary', () => {
    const listens = [listenAt(2025, 1, 31), listenAt(2025, 2, 1), listenAt(2025, 2, 2)];
    assert.equal(longestStreak(listens).days, 3);
  });
});

describe('peaks', () => {
  it('finds the busiest weekday and hour', () => {
    const monday = new Date(2025, 5, 2, 21).getTime(); // Monday
    const listens = [
      { listenedAt: monday },
      { listenedAt: monday + 60_000 },
      { listenedAt: new Date(2025, 5, 3, 8).getTime() },
    ];
    assert.equal(weekdayPeak(listens).label, 'Monday');
    assert.equal(hourPeak(listens).hour, 21);
  });

  it('puts weekday and hour counts in a Monday-first 7x24 matrix', () => {
    const monday = new Date(2025, 5, 2, 21).getTime(); // Monday
    const sunday = new Date(2025, 5, 8, 9).getTime();
    const matrix = hourWeekdayCounts([{ listenedAt: monday }, { listenedAt: sunday }]);
    assert.deepEqual(matrix.rows, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    assert.equal(matrix.cols.length, 24);
    assert.equal(matrix.values[0][21], 1);
    assert.equal(matrix.values[6][9], 1);
    assert.equal(matrix.values[0][9], 0);
  });
});

describe('concentration', () => {
  it('is the share of the top artists', () => {
    const artists = [{ playcount: 50 }, { playcount: 30 }, { playcount: 10 }];
    assert.equal(concentration(artists, 100, 2), 0.8);
    assert.equal(concentration(artists, 0), 0);
  });
});

describe('dailyCounts', () => {
  it('keeps one entry per calendar day, zero-filled and levelled', () => {
    const range = yearRange(2025);
    const days = dailyCounts(
      [listenAt(2025, 1, 2), listenAt(2025, 1, 2), listenAt(2025, 12, 31)],
      range.fromMs,
      range.toMs
    );

    assert.equal(days.length, 365);
    assert.deepEqual(
      { date: days[0].date, count: days[0].count, level: days[0].level },
      { date: '2025-01-01', count: 0, level: 0 }
    );
    assert.equal(days[1].count, 2);
    // Two plays on a quiet day are still the peak of this year.
    assert.equal(days[1].level, 4);
    assert.equal(days[364].date, '2025-12-31');
  });
});

describe('listening time', () => {
  it('charges 3.5 minutes for every listen without a duration', () => {
    const summary = buildWrapped({
      year: 2025,
      listens: [
        listenAt(2025, 1, 1),
        { listenedAt: new Date(2025, 0, 2, 12, 0).getTime(), artist: 'A' },
      ],
      aggregate: {},
    });
    assert.equal(summary.listeningMs, 180000 + 3.5 * 60000);
    assert.equal(summary.listeningEstimated, true);
  });
});

describe('busiestDay', () => {
  it('returns the day with the most plays, labelled in local time', () => {
    const listens = [
      listenAt(2025, 3, 4, 9),
      listenAt(2025, 3, 4, 10),
      listenAt(2025, 4, 1, 9),
    ];
    assert.deepEqual(busiestDay(listens), { date: '2025-03-04', label: '4 Mar 2025', plays: 2 });
    assert.equal(busiestDay([]), null);
  });
});

describe('buildWrapped', () => {
  it('summarises a year from one listen set', () => {
    const listens = [
      listenAt(2025, 1, 1),
      listenAt(2025, 1, 2),
      listenAt(2025, 6, 1),
      listenAt(2024, 12, 31),
    ];
    const summary = buildWrapped({
      year: 2025,
      listens,
      aggregate: {
        topArtists: [{ rank: 1, name: 'A', playcount: 3 }],
        topAlbums: [{ rank: 1, name: 'B', playcount: 3 }],
        topTracks: [{ rank: 1, name: 'C', playcount: 3 }],
        uniqueArtists: 1,
        uniqueAlbums: 1,
        uniqueTracks: 1,
      },
      topTags: [{ name: 'pop', count: 10 }],
    });

    assert.equal(summary.plays, 3);
    assert.equal(summary.busiestMonth.month, 1);
    assert.equal(summary.streak.days, 2);
    assert.equal(summary.concentration, 1);
    assert.equal(summary.uniqueArtists, 1);
    assert.equal(summary.sparse, true);
    assert.equal(summary.topTags.length, 1);
    assert.equal(summary.listeningMs, 3 * 180000);
    assert.equal(summary.activeDays, 3);
    assert.equal(summary.averagePerActiveDay, 1);
    assert.deepEqual(summary.busiestDay, { date: '2025-01-01', label: '1 Jan 2025', plays: 1 });
    assert.equal(summary.daily.length, 365);
    assert.equal(summary.hourWeekday.values[2][12], 1);
  });

  it('counts listens whose provider timestamp is in seconds', () => {
    // Real ListenBrainz/Last.fm listens carry epoch seconds; reading them as
    // milliseconds put them in 1970 and filtered the whole year out.
    const seconds = (year, month, day) =>
      Math.floor(new Date(year, month - 1, day, 20, 0).getTime() / 1000);

    const summary = buildWrapped({
      year: 2025,
      listens: [
        { listenedAt: seconds(2025, 3, 4), artist: 'A' },
        { listenedAt: seconds(2025, 3, 5), artist: 'A' },
        { listenedAt: seconds(2026, 1, 2), artist: 'A' },
      ],
      aggregate: { topArtists: [{ rank: 1, name: 'A', playcount: 2 }] },
    });

    assert.equal(summary.plays, 2);
    assert.equal(summary.busiestMonth.month, 3);
    assert.equal(summary.streak.days, 2);
    assert.equal(summary.hour.hour, 20);
  });
});
