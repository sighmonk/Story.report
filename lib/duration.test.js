import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MS_PER_MINUTE,
  formatListeningTime,
  normalizeTimeUnit,
  summarizeListeningTime,
} from './duration.js';

const minutes = (value) => Math.round(value * MS_PER_MINUTE);

test('auto keeps the historic formatDuration strings', () => {
  const cases = [
    [0, '0 minutes'],
    [1, '1 minute'],
    [45, '45 minutes'],
    [60, '1 hour'],
    [61, '1 hour, 1 minute'],
    [60 * 23 + 59, '23 hours, 59 minutes'],
    [24 * 60, '1 day'],
    [24 * 60 + 1, '1 day'],
    [24 * 60 + 60, '1 day, 1 hour'],
    [3 * 24 * 60 + 21 * 60, '3 days, 21 hours'],
    [2 * 24 * 60 + 60, '2 days, 1 hour'],
  ];

  for (const [totalMinutes, expected] of cases) {
    assert.equal(formatListeningTime(minutes(totalMinutes), 'auto'), expected);
    assert.equal(formatListeningTime(minutes(totalMinutes)), expected, 'auto is the default');
  }
});

test('hours uses one decimal below ten and groups large values', () => {
  assert.equal(formatListeningTime(minutes(210), 'hours'), '3.5 h');
  assert.equal(formatListeningTime(minutes(45), 'hours'), '0.8 h');
  assert.equal(formatListeningTime(minutes(1234 * 60), 'hours'), '1 234 h');
  assert.equal(formatListeningTime(0, 'hours'), '0 h');
  // 9 h 57 min rounds to 10 h, which must not print "10.0 h".
  assert.equal(formatListeningTime(minutes(9 * 60 + 57), 'hours'), '10 h');
});

test('minutes always prints whole minutes', () => {
  assert.equal(formatListeningTime(minutes(74_040), 'minutes'), '74 040 min');
  assert.equal(formatListeningTime(minutes(1234), 'minutes'), '1 234 min');
  assert.equal(formatListeningTime(minutes(59.5), 'minutes'), '60 min');
  assert.equal(formatListeningTime(0, 'minutes'), '0 min');
});

test('normalizeTimeUnit falls back to auto', () => {
  assert.equal(normalizeTimeUnit('HOURS'), 'hours');
  assert.equal(normalizeTimeUnit(' minutes '), 'minutes');
  assert.equal(normalizeTimeUnit('weeks'), 'auto');
  assert.equal(normalizeTimeUnit(null), 'auto');
});

test('summarizeListeningTime prefers measured durations', () => {
  const measured = summarizeListeningTime([{ durationMs: 180_000 }, { durationMs: 240_000 }]);
  assert.equal(measured.totalMs, 420_000);
  assert.equal(measured.estimated, false);
  assert.equal(measured.unknownListens, 0);

  const mixed = summarizeListeningTime([{ durationMs: 180_000 }, {}]);
  assert.equal(mixed.unknownListens, 1);
  assert.equal(mixed.totalMs, 180_000 + 3.5 * MS_PER_MINUTE);
  assert.equal(mixed.estimated, true);

  const none = summarizeListeningTime([]);
  assert.equal(none.totalMs, 0);
  assert.equal(none.estimated, false);

  const invalid = summarizeListeningTime([{ durationMs: 'abc' }, { durationMs: -5 }]);
  assert.equal(invalid.unknownListens, 2);
  assert.equal(invalid.estimated, true);
});
