import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  epochRangeToMonths,
  isMonthKey,
  lastMonths,
  localIsoDate,
  monthKey,
  monthLabel,
  monthToRange,
  monthsBetween,
  monthsToRange,
  rangeToMonths,
  toggleMonthInMultiSelect,
  toggleMonthSelection,
} from './months.js';

describe('monthToRange', () => {
  it('starts on the 1st and ends on the last day of the month', () => {
    assert.deepEqual(monthToRange('2026-11'), { from: '2026-11-01', to: '2026-11-30' });
    assert.deepEqual(monthToRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
    assert.deepEqual(monthToRange('2024-02'), { from: '2024-02-01', to: '2024-02-29' });
    assert.deepEqual(monthToRange('2026-01'), { from: '2026-01-01', to: '2026-01-31' });
  });

  it('rejects malformed keys', () => {
    assert.deepEqual(monthToRange('2026-13'), { from: '', to: '' });
    assert.deepEqual(monthToRange('Nov'), { from: '', to: '' });
  });
});

describe('monthKey / monthLabel / isMonthKey', () => {
  it('formats local months', () => {
    assert.equal(monthKey(new Date(2026, 10, 15)), '2026-11');
    assert.equal(monthLabel('2026-11'), 'Nov 2026');
    assert.equal(monthLabel('2026-01'), 'Jan 2026');
    assert.equal(isMonthKey('2026-11'), true);
    assert.equal(isMonthKey('2026-1'), false);
  });
});

describe('lastMonths', () => {
  it('lists complete months newest first and excludes the current one', () => {
    const months = lastMonths(new Date(2026, 11, 15), 12);

    assert.equal(months.length, 12);
    assert.equal(months[0].key, '2026-11');
    assert.equal(months[0].label, 'Nov 2026');
    assert.deepEqual({ from: months[0].from, to: months[0].to }, {
      from: '2026-11-01',
      to: '2026-11-30',
    });
    assert.equal(months[11].key, '2025-12');
  });

  it('crosses the year boundary', () => {
    const months = lastMonths(new Date(2026, 0, 5), 3);

    assert.deepEqual(months.map((month) => month.key), ['2025-12', '2025-11', '2025-10']);
  });
});

describe('monthsBetween', () => {
  it('is inclusive and order independent', () => {
    assert.deepEqual(monthsBetween('2026-10', '2025-12'), ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
    assert.deepEqual(monthsBetween('2026-10', '2026-11'), ['2026-10', '2026-11']);
    assert.deepEqual(monthsBetween('2026-11', '2026-11'), ['2026-11']);
  });
});

describe('rangeToMonths', () => {
  it('maps whole-month ranges to keys', () => {
    assert.deepEqual(rangeToMonths('2026-10-01', '2026-11-30'), ['2026-10', '2026-11']);
    assert.deepEqual(rangeToMonths('2026-11-01', '2026-11-30'), ['2026-11']);
  });

  it('returns nothing for partial, reversed or malformed ranges', () => {
    assert.deepEqual(rangeToMonths('2026-11-02', '2026-11-30'), []);
    assert.deepEqual(rangeToMonths('2026-11-01', '2026-11-29'), []);
    assert.deepEqual(rangeToMonths('2026-12-01', '2026-11-30'), []);
    assert.deepEqual(rangeToMonths('', ''), []);
  });
});

describe('monthsToRange', () => {
  it('spans the earliest and latest selected month', () => {
    assert.deepEqual(monthsToRange(['2026-09', '2026-11', '2026-10']), {
      from: '2026-09-01',
      to: '2026-11-30',
    });
    assert.deepEqual(monthsToRange([]), { from: '', to: '' });
  });
});

describe('toggleMonthSelection', () => {
  it('plain clicks select a single month and deselect it again', () => {
    assert.deepEqual(toggleMonthSelection([], '2026-11'), ['2026-11']);
    assert.deepEqual(toggleMonthSelection(['2026-10'], '2026-11'), ['2026-11']);
    assert.deepEqual(toggleMonthSelection(['2026-11'], '2026-11'), []);
  });

  it('extends from the anchor into a contiguous range', () => {
    assert.deepEqual(
      toggleMonthSelection(['2026-11'], '2026-09', { extend: true, anchor: '2026-11' }),
      ['2026-09', '2026-10', '2026-11']
    );
    assert.deepEqual(
      toggleMonthSelection(['2026-10', '2026-11'], '2026-12', { extend: true, anchor: '2026-11' }),
      ['2026-11', '2026-12']
    );
  });

  it('resets to the clicked month when there is no anchor', () => {
    assert.deepEqual(toggleMonthSelection(['2026-09', '2026-11'], '2026-10', { extend: true }), ['2026-10']);
  });

  it('ignores a malformed key', () => {
    assert.deepEqual(toggleMonthSelection(['2026-11'], 'November'), ['2026-11']);
  });
});

describe('toggleMonthInMultiSelect', () => {
  it('adds and removes months without a modifier', () => {
    assert.deepEqual(toggleMonthInMultiSelect([], '2026-11'), ['2026-11']);
    assert.deepEqual(toggleMonthInMultiSelect(['2026-11'], '2026-09'), ['2026-09', '2026-11']);
    assert.deepEqual(toggleMonthInMultiSelect(['2026-09', '2026-11'], '2026-11'), ['2026-09']);
    assert.deepEqual(toggleMonthInMultiSelect(['2026-11'], '2026-11'), []);
  });

  it('allows a gap and spans it through monthsToRange', () => {
    const selected = toggleMonthInMultiSelect(['2026-01', '2026-03'], '2026-05');
    assert.deepEqual(selected, ['2026-01', '2026-03', '2026-05']);
    assert.deepEqual(monthsToRange(selected), { from: '2026-01-01', to: '2026-05-31' });
  });

  it('ignores duplicates and malformed keys', () => {
    assert.deepEqual(toggleMonthInMultiSelect(['2026-11', '2026-11'], '2026-10'), ['2026-10', '2026-11']);
    assert.deepEqual(toggleMonthInMultiSelect(['2026-11'], 'November'), ['2026-11']);
  });
});

describe('epochRangeToMonths', () => {
  it('reads a cached monthRange in local time', () => {
    const from = Math.floor(new Date(2026, 10, 1, 0, 0, 0).getTime() / 1000);
    const to = Math.floor(new Date(2026, 10, 30, 23, 59, 59).getTime() / 1000);

    assert.deepEqual(epochRangeToMonths({ from, to }), ['2026-11']);
    assert.deepEqual(epochRangeToMonths(null), []);
  });

  it('round-trips localIsoDate', () => {
    assert.equal(localIsoDate(new Date(2026, 0, 9)), '2026-01-09');
  });
});
