import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildPerDayCounts,
  buildRhythm,
  busiestDays,
  longestStreak,
  playsByHour,
  playsByWeekday,
  topArtistConcentration,
} from './rhythm.js';

const at = (day, hour = 12) => new Date(2026, 10, day, hour, 0, 0).getTime();
const listens = (...days) => days.map(([day, hour]) => ({ listenedAt: at(day, hour) }));

test('per-day counts are local calendar days in order', () => {
  const counts = buildPerDayCounts(listens([3, 9], [3, 21], [1, 8]));
  assert.deepEqual([...counts.entries()], [
    ['2026-11-01', 1],
    ['2026-11-03', 2],
  ]);
});

test('busiest and quietest active day ignore empty days', () => {
  const result = busiestDays(listens([5, 9], [5, 21], [5, 23], [9, 8]));
  assert.deepEqual(result.busiest, { date: '2026-11-05', plays: 3 });
  assert.deepEqual(result.quietest, { date: '2026-11-09', plays: 1 });
  assert.equal(result.activeDays, 2);

  assert.deepEqual(busiestDays([]), { busiest: null, quietest: null, activeDays: 0 });
});

test('a single play is both the busiest and the quietest day', () => {
  const result = busiestDays(listens([12, 4]));
  assert.deepEqual(result.busiest, { date: '2026-11-12', plays: 1 });
  assert.deepEqual(result.quietest, { date: '2026-11-12', plays: 1 });
});

test('hours are bucketed in local time', () => {
  const hours = playsByHour(listens([4, 0], [4, 23], [4, 23], [5, 7]));
  assert.equal(hours[0], 1);
  assert.equal(hours[23], 2);
  assert.equal(hours[7], 1);
  assert.equal(hours.reduce((sum, value) => sum + value, 0), 4);
});

test('weekdays start on Monday', () => {
  // 2 Nov 2026 is a Monday, 8 Nov 2026 is a Sunday.
  const days = playsByWeekday(listens([2, 10], [8, 10], [8, 11]));
  assert.deepEqual(days, [1, 0, 0, 0, 0, 0, 2]);
});

test('the longest streak spans consecutive days only', () => {
  const streak = longestStreak(listens([1, 9], [2, 9], [3, 9], [6, 9], [7, 9]));
  assert.deepEqual(streak, { days: 3, from: '2026-11-01', to: '2026-11-03' });

  const single = longestStreak(listens([20, 9]));
  assert.deepEqual(single, { days: 1, from: '2026-11-20', to: '2026-11-20' });

  assert.deepEqual(longestStreak([]), { days: 0, from: null, to: null });
});

test('the streak works across a month boundary', () => {
  const timestamps = [
    new Date(2026, 0, 30, 12).getTime(),
    new Date(2026, 0, 31, 12).getTime(),
    new Date(2026, 1, 1, 12).getTime(),
    new Date(2026, 1, 2, 12).getTime(),
  ];
  const streak = longestStreak(timestamps.map((listenedAt) => ({ listenedAt })));
  assert.equal(streak.days, 4);
  assert.equal(streak.from, '2026-01-30');
  assert.equal(streak.to, '2026-02-02');
});

test('top-artist concentration sums the leading artists', () => {
  const artists = [
    { playcount: 40 },
    { playcount: 30 },
    { playcount: 20 },
    { playcount: 10 },
    { playcount: 5 },
    { playcount: 1 },
  ];
  const result = topArtistConcentration(artists, 200);
  assert.equal(result.plays, 105);
  assert.equal(result.share, 0.525);
  assert.equal(result.count, 5);

  assert.equal(topArtistConcentration([], 0).share, 0);
});

test('buildRhythm exposes the stored shape', () => {
  const rhythm = buildRhythm(listens([1, 8], [2, 9]));
  assert.equal(rhythm.perDay.length, 2);
  assert.deepEqual(rhythm.streak, { days: 2, from: '2026-11-01', to: '2026-11-02' });
  assert.equal(rhythm.hours.length, 24);
  assert.equal(rhythm.weekdays.length, 7);
  assert.equal(rhythm.busiestDays.activeDays, 2);
});

test('seconds-shaped provider timestamps bucket on the real local days', () => {
  // ListenBrainz `listened_at` and Last.fm `date.uts` are epoch seconds.
  const providerListens = [
    { listenedAt: Math.floor(new Date(2026, 10, 1, 9, 0).getTime() / 1000) },
    { listenedAt: Math.floor(new Date(2026, 10, 2, 9, 0).getTime() / 1000) },
    { listenedAt: Math.floor(new Date(2026, 10, 2, 21, 0).getTime() / 1000) },
  ];

  const rhythm = buildRhythm(providerListens);

  assert.deepEqual(rhythm.streak, { days: 2, from: '2026-11-01', to: '2026-11-02' });
  assert.deepEqual(rhythm.busiestDays.busiest, { date: '2026-11-02', plays: 2 });
  assert.equal(rhythm.hours[9], 2);
  assert.equal(rhythm.hours[21], 1);
  assert.equal(rhythm.hours[0], 0);
});
