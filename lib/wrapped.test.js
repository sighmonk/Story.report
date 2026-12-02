import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildWrapped,
  busiestMonth,
  concentration,
  hourPeak,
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
});

describe('concentration', () => {
  it('is the share of the top artists', () => {
    const artists = [{ playcount: 50 }, { playcount: 30 }, { playcount: 10 }];
    assert.equal(concentration(artists, 100, 2), 0.8);
    assert.equal(concentration(artists, 0), 0);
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
