import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  EARLIEST_YEAR,
  WRAPPED_ACCENT_ENTRY,
  WRAPPED_DEFAULT_ACCENT,
  defaultWrappedYear,
  readWrappedAccent,
  resolveYear,
  saveWrappedAccent,
  wrappedYearHref,
  yearOptions,
} from './wrapped.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

describe('defaultWrappedYear', () => {
  it('returns the current calendar year, not the previous one', () => {
    assert.equal(defaultWrappedYear(new Date(2026, 11, 2)), 2026);
    assert.equal(defaultWrappedYear(new Date(2026, 0, 1)), 2026);
  });
});

describe('resolveYear', () => {
  it('accepts the current year and earlier years', () => {
    assert.equal(resolveYear('2026', 2026), 2026);
    assert.equal(resolveYear(2019, 2026), 2019);
    assert.equal(resolveYear(String(EARLIEST_YEAR), 2026), EARLIEST_YEAR);
  });

  it('rejects a future year', () => {
    assert.equal(resolveYear('2027', 2026), null);
  });

  it('rejects a year before the history starts', () => {
    assert.equal(resolveYear(EARLIEST_YEAR - 1, 2026), null);
  });

  it('rejects missing or malformed values', () => {
    assert.equal(resolveYear(undefined, 2026), null);
    assert.equal(resolveYear('', 2026), null);
    assert.equal(resolveYear('twenty', 2026), null);
    assert.equal(resolveYear('2026-01', 2026), 2026);
    assert.equal(resolveYear('2026.9', 2026), 2026);
  });
});

describe('yearOptions', () => {
  it('lists every selectable year newest first', () => {
    const years = yearOptions(2026);
    assert.equal(years[0], 2026);
    assert.equal(years.at(-1), EARLIEST_YEAR);
    assert.equal(years.length, 2026 - EARLIEST_YEAR + 1);
  });
});

describe('wrappedYearHref', () => {
  it('puts the year in the URL so the server can resolve the deck', () => {
    assert.equal(wrappedYearHref(2026), '/wrapped?year=2026');
  });
});

describe('wrapped accent memory', () => {
  it('starts from the deck default', () => {
    assert.equal(WRAPPED_DEFAULT_ACCENT, '#f2b544');
    assert.equal(readWrappedAccent(memoryStorage()), WRAPPED_DEFAULT_ACCENT);
  });

  it('round-trips a valid accent in lower case', () => {
    const store = memoryStorage();
    assert.equal(saveWrappedAccent(store, '#F2B544'), true);
    assert.equal(store.getItem(WRAPPED_ACCENT_ENTRY), '#f2b544');
    assert.equal(readWrappedAccent(store), '#f2b544');
  });

  it('ignores an invalid stored value or write', () => {
    assert.equal(readWrappedAccent(memoryStorage({ [WRAPPED_ACCENT_ENTRY]: 'gold' })), WRAPPED_DEFAULT_ACCENT);
    assert.equal(saveWrappedAccent(memoryStorage(), 'gold'), false);
  });

  it('survives a storage that throws', () => {
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    assert.equal(readWrappedAccent(broken), WRAPPED_DEFAULT_ACCENT);
    assert.equal(saveWrappedAccent(broken, '#abcdef'), false);
  });
});
