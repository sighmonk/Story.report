import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  STATS_MAX_DAYS,
  STATS_TIME_BUDGET_MS,
  dayCount,
  describeStatsError,
  normalizeStatsSource,
  previousRange,
  shiftDate,
  statsTimeBudgetMs,
  todayIso,
  validateStatsRange,
} from './stats-fetch.js';

const NOW = new Date(2026, 11, 3, 12, 0, 0);

describe('stats request rules', () => {
  it('accepts a whole month and reports its kind', () => {
    const result = validateStatsRange({ from: '2026-11-01', to: '2026-11-30' }, { now: NOW });
    assert.equal(result.ok, true);
    assert.deepEqual(result.body, { from: '2026-11-01', to: '2026-11-30', days: 30, kind: 'month' });
  });

  it('accepts a whole year up to the 400-day cap', () => {
    const year = validateStatsRange({ from: '2025-01-01', to: '2025-12-31' }, { now: NOW });
    assert.equal(year.ok, true);
    assert.equal(year.body.kind, 'year');
    assert.equal(year.body.days, 365);

    const tooLong = validateStatsRange(
      { from: '2024-01-01', to: '2026-01-04' },
      { now: NOW }
    );
    assert.equal(tooLong.ok, false);
    assert.match(tooLong.error, new RegExp(String(STATS_MAX_DAYS)));
  });

  it('accepts the current year up to today as year-to-date', () => {
    const result = validateStatsRange({ from: '2026-01-01', to: '2026-12-03' }, { now: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.body.kind, 'year-to-date');
    assert.equal(result.body.days, 337);
  });

  it('rejects malformed, reversed and future ranges', () => {
    assert.equal(validateStatsRange({ from: '2026-11-01' }, { now: NOW }).ok, false);
    assert.equal(validateStatsRange({ from: '2026-11-30', to: '2026-11-01' }, { now: NOW }).ok, false);
    assert.equal(validateStatsRange({ from: '2026-11-01', to: '2026-12-04' }, { now: NOW }).ok, false);
    assert.equal(validateStatsRange({ from: '2026-02-30', to: '2026-03-01' }, { now: NOW }).ok, false);
  });

  it('builds the equal-length range immediately before', () => {
    assert.deepEqual(previousRange({ from: '2026-11-01', to: '2026-11-30' }), {
      from: '2026-10-02',
      to: '2026-10-31',
    });
    assert.deepEqual(previousRange({ from: '2026-01-01', to: '2026-01-01' }), {
      from: '2025-12-31',
      to: '2025-12-31',
    });
    assert.deepEqual(previousRange({ from: '2025-01-01', to: '2025-12-31' }), {
      from: '2024-01-02',
      to: '2024-12-31',
    });
  });

  it('handles month and leap-year boundaries', () => {
    assert.equal(dayCount('2024-02-01', '2024-02-29'), 29);
    assert.equal(dayCount('2023-02-01', '2023-02-28'), 28);
    assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
    assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  });

  it('normalises sources and formats local today', () => {
    assert.equal(normalizeStatsSource('LastFM'), 'lastfm');
    assert.equal(normalizeStatsSource('unknown'), 'listenbrainz');
    assert.equal(todayIso(NOW), '2026-12-03');
  });

  it('turns provider failures into readable messages', () => {
    assert.match(describeStatsError({ status: 404 }), /No account/);
    assert.match(describeStatsError({ status: 403 }), /refused/);
    assert.match(describeStatsError({ status: 429 }), /rate limiting/);
    assert.match(describeStatsError({ status: 503 }), /unavailable/);
    assert.equal(describeStatsError(new Error('boom')), 'boom');
  });
});

describe('stats time budget', () => {
  it('defaults to one minute', () => {
    assert.equal(STATS_TIME_BUDGET_MS, 60_000);
    assert.equal(statsTimeBudgetMs({}), 60_000);
  });

  it('honours STATS_TIMEOUT_MS and lets 0 disable the budget', () => {
    assert.equal(statsTimeBudgetMs({ STATS_TIMEOUT_MS: '15000' }), 15_000);
    assert.equal(statsTimeBudgetMs({ STATS_TIMEOUT_MS: '0' }), 0);
  });

  it('ignores invalid values', () => {
    for (const value of ['', 'soon', '-1', 'NaN']) {
      assert.equal(statsTimeBudgetMs({ STATS_TIMEOUT_MS: value }), 60_000, value);
    }
  });
});
