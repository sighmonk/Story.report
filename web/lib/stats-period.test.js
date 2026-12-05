import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  defaultRange,
  isWholeYear,
  parseDateParam,
  rangeKind,
  resolveRequestedRange,
  resolveStatsPeriod,
  sameRange,
  statsRangeForYear,
  yearOptions,
} from './stats-period.js';

describe('parseDateParam', () => {
  it('accepts real dates only', () => {
    assert.equal(parseDateParam('2026-11-01'), '2026-11-01');
    assert.equal(parseDateParam('2026-02-30'), null);
    assert.equal(parseDateParam('01/11/2026'), null);
    assert.equal(parseDateParam(undefined), null);
    assert.equal(parseDateParam(['2026-11-01', '2026-12-01']), '2026-11-01');
  });
});

describe('resolveRequestedRange', () => {
  it('needs both dates in order', () => {
    assert.deepEqual(resolveRequestedRange({ from: '2026-10-01', to: '2026-10-31' }), {
      from: '2026-10-01',
      to: '2026-10-31',
    });
    assert.equal(resolveRequestedRange({ from: '2026-10-01' }), null);
    assert.equal(resolveRequestedRange({ from: '2026-11-01', to: '2026-10-31' }), null);
  });
});

describe('rangeKind', () => {
  it('classifies whole months, whole years and custom ranges', () => {
    assert.equal(rangeKind('2026-10-01', '2026-10-31'), 'month');
    assert.equal(rangeKind('2026-09-01', '2026-10-31'), 'months');
    assert.equal(rangeKind('2025-01-01', '2025-12-31'), 'year');
    assert.equal(rangeKind('2026-01-01', '2026-12-05'), 'year-to-date');
    assert.equal(rangeKind('2026-01-01', '2026-01-01'), 'year-to-date');
    assert.equal(rangeKind('2026-10-05', '2026-10-20'), 'custom');
    assert.equal(rangeKind(null, null), 'none');
  });

  it('does not treat a year spanning two calendar years as a whole year', () => {
    assert.equal(isWholeYear('2025-01-01', '2026-12-31'), false);
    assert.equal(rangeKind('2025-01-01', '2026-12-31'), 'months');
  });
});

describe('sameRange', () => {
  it('compares both bounds', () => {
    assert.equal(sameRange({ from: 'a', to: 'b' }, { from: 'a', to: 'b' }), true);
    assert.equal(sameRange({ from: 'a', to: 'b' }, { from: 'a', to: 'c' }), false);
    assert.equal(sameRange(null, { from: 'a', to: 'b' }), false);
  });
});

describe('defaultRange', () => {
  it('is the previous full local month', () => {
    assert.deepEqual(defaultRange(new Date(2026, 0, 15)), {
      from: '2025-12-01',
      to: '2025-12-31',
    });
    assert.deepEqual(defaultRange(new Date(2024, 2, 31)), {
      from: '2024-02-01',
      to: '2024-02-29',
    });
  });
});

describe('yearOptions', () => {
  it('lists the current year first, ending today', () => {
    const years = yearOptions(new Date(2026, 5, 1), 2);
    assert.deepEqual(
      years.map((entry) => entry.year),
      [2026, 2025, 2024]
    );
    assert.deepEqual(years[0], {
      year: 2026,
      label: '2026 (so far)',
      from: '2026-01-01',
      to: '2026-06-01',
    });
    assert.deepEqual(years[1], { year: 2025, label: '2025', from: '2025-01-01', to: '2025-12-31' });
  });

  it('labels December 31 as a complete year', () => {
    const [current] = yearOptions(new Date(2026, 11, 31), 1);
    assert.deepEqual(current, {
      year: 2026,
      label: '2026',
      from: '2026-01-01',
      to: '2026-12-31',
    });
    assert.equal(rangeKind(current.from, current.to), 'year');
  });

  it('offers a one-day current year on January 1', () => {
    const [current] = yearOptions(new Date(2026, 0, 1), 1);
    assert.deepEqual(current, {
      year: 2026,
      label: '2026 (so far)',
      from: '2026-01-01',
      to: '2026-01-01',
    });
    assert.equal(rangeKind(current.from, current.to), 'year-to-date');
  });
});

describe('statsRangeForYear', () => {
  it('covers a past year in full', () => {
    assert.deepEqual(statsRangeForYear(2025, new Date(2026, 11, 5)), {
      from: '2025-01-01',
      to: '2025-12-31',
    });
  });

  it('runs the current year up to today', () => {
    assert.deepEqual(statsRangeForYear(2026, new Date(2026, 11, 5)), {
      from: '2026-01-01',
      to: '2026-12-05',
    });
  });

  it('is a whole year on December 31', () => {
    assert.deepEqual(statsRangeForYear(2026, new Date(2026, 11, 31)), {
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });

  it('rejects a non-numeric year', () => {
    assert.equal(statsRangeForYear('soon'), null);
  });
});

describe('resolveStatsPeriod', () => {
  const cachedRange = { from: '2026-11-01', to: '2026-11-30' };

  it('defaults to the cached report', () => {
    const period = resolveStatsPeriod({ cachedRange });
    assert.equal(period.usesCached, true);
    assert.deepEqual(period.effective, cachedRange);
    assert.equal(period.requested, null);
    assert.equal(period.notice, null);
  });

  it('reports a requested range that is not cached instead of inventing data', () => {
    const period = resolveStatsPeriod({
      searchParams: { from: '2026-09-01', to: '2026-09-30' },
      cachedRange,
    });
    assert.equal(period.usesCached, false);
    assert.equal(period.notice, 'missing');
    assert.deepEqual(period.effective, { from: '2026-09-01', to: '2026-09-30' });
  });

  it('accepts the cached range from the URL', () => {
    const period = resolveStatsPeriod({
      searchParams: { from: cachedRange.from, to: cachedRange.to },
      cachedRange,
    });
    assert.equal(period.usesCached, true);
    assert.equal(period.notice, null);
  });

  it('falls back to the previous month when nothing is cached', () => {
    const period = resolveStatsPeriod({ cachedRange: null, now: new Date(2026, 11, 2) });
    assert.equal(period.usesCached, false);
    assert.equal(period.notice, 'no-report');
    assert.deepEqual(period.effective, { from: '2026-11-01', to: '2026-11-30' });
  });

  it('ignores malformed params', () => {
    const period = resolveStatsPeriod({ searchParams: { from: 'nope', to: '2026-11-30' }, cachedRange });
    assert.equal(period.usesCached, true);
    assert.equal(period.requested, null);
  });

  it('uses a fetched statistics range when it is the requested one', () => {
    const cachedStatsRange = { from: '2026-10-01', to: '2026-10-31' };
    const period = resolveStatsPeriod({
      searchParams: cachedStatsRange,
      cachedRange,
      cachedStatsRange,
    });
    assert.equal(period.usesCached, true);
    assert.equal(period.source, 'stats');
    assert.equal(period.notice, null);
  });

  it('prefers the monthly report when both caches hold the same range', () => {
    const period = resolveStatsPeriod({
      searchParams: cachedRange,
      cachedRange,
      cachedStatsRange: cachedRange,
    });
    assert.equal(period.source, 'report');
  });

  it('defaults to a fetched range when no monthly report is cached', () => {
    const cachedStatsRange = { from: '2025-01-01', to: '2025-12-31' };
    const period = resolveStatsPeriod({ cachedRange: null, cachedStatsRange });
    assert.equal(period.usesCached, true);
    assert.equal(period.source, 'stats');
    assert.deepEqual(period.effective, cachedStatsRange);
  });
});
