import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  LAYOUT_STORAGE_KEY,
  clearLayout,
  currentMonthKey,
  readLayout,
  saveLayout,
  validateLayoutConfig,
} from './layout.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const look = {
  font: 'Inter',
  fontSecondary: 'Lora',
  useSecondaryFont: true,
  bg: '#101820',
  accent: '#f2aa4c',
  footer: 'Made with Story report',
  displayName: 'Maja',
  mosaicArtistCount: 5,
  wordCloudTagCount: 30,
  wordCloudIncludeTags: true,
  enableMosaic: true,
  enableStatistics: false,
  enableTopItems: true,
  enableWordCloud: false,
  enableBusiestDay: true,
  enableRhythm: true,
  enableWeekday: false,
  enableStreak: true,
  enableGenreBars: false,
  enableConcentration: true,
  textColorMode: 'dark',
  timeUnits: 'hours',
  customDateRange: true,
  from: '2026-10-01',
  to: '2026-10-31',
};

describe('currentMonthKey', () => {
  it('is the previous full calendar month', () => {
    assert.equal(currentMonthKey(new Date(2026, 11, 1)), '2026-11');
    assert.equal(currentMonthKey(new Date(2026, 0, 31)), '2025-12');
  });
});

describe('validateLayoutConfig', () => {
  it('keeps a complete valid look', () => {
    assert.deepEqual(validateLayoutConfig(look), { ...look, bg: '#101820', accent: '#f2aa4c' });
  });

  it('drops invalid colours, enums and out-of-range counts', () => {
    const config = validateLayoutConfig({
      font: 'Inter',
      bg: 'red',
      accent: '#12345',
      textColorMode: 'sepia',
      timeUnits: 'weeks',
      mosaicArtistCount: 99,
      wordCloudTagCount: 51,
      enableMosaic: 'yes',
    });

    assert.equal(config.font, 'Inter');
    assert.equal(config.bg, undefined);
    assert.equal(config.accent, undefined);
    assert.equal(config.textColorMode, undefined);
    assert.equal(config.timeUnits, undefined);
    assert.equal(config.mosaicArtistCount, undefined);
    assert.equal(config.wordCloudTagCount, undefined);
    assert.equal(config.enableMosaic, undefined);
  });

  it('keeps a tag cloud count inside 1…30', () => {
    const keep = (value) => validateLayoutConfig({ font: 'Inter', wordCloudTagCount: value });
    assert.equal(keep(1).wordCloudTagCount, 1);
    assert.equal(keep(30).wordCloudTagCount, 30);
    assert.equal(keep(0).wordCloudTagCount, undefined);
    assert.equal(keep(31).wordCloudTagCount, undefined);
    assert.equal(keep(12.5).wordCloudTagCount, undefined);
  });

  it('keeps the include-tags switch as a boolean', () => {
    const keep = (value) => validateLayoutConfig({ font: 'Inter', wordCloudIncludeTags: value });
    assert.equal(keep(true).wordCloudIncludeTags, true);
    assert.equal(keep(false).wordCloudIncludeTags, false);
    assert.equal(keep('yes').wordCloudIncludeTags, undefined);
  });

  it('falls back to the default month for a reversed range', () => {
    const config = validateLayoutConfig({ ...look, from: '2026-10-31', to: '2026-10-01' });

    assert.equal(config.customDateRange, false);
    assert.equal(config.from, '');
    assert.equal(config.to, '');
  });

  it('rejects a non-object', () => {
    assert.equal(validateLayoutConfig(null), null);
    assert.equal(validateLayoutConfig('nope'), null);
  });

  it('never carries credentials through', () => {
    const config = validateLayoutConfig({ ...look, username: 'maja', apiKey: 'secret' });

    assert.equal(config.username, undefined);
    assert.equal(config.apiKey, undefined);
  });
});

describe('readLayout', () => {
  it('round-trips a look saved for the current period', () => {
    const storage = memoryStorage();
    const now = new Date(2026, 11, 15);

    assert.equal(saveLayout(storage, look, { now }), true);
    assert.deepEqual(readLayout(storage, { now }), { ...look, bg: '#101820', accent: '#f2aa4c' });
  });

  it('ignores a look from an earlier period', () => {
    const storage = memoryStorage();
    saveLayout(storage, look, { now: new Date(2026, 10, 15) }); // October

    assert.equal(readLayout(storage, { now: new Date(2026, 11, 15) }), null);
  });

  it('clears a corrupted entry instead of crashing', () => {
    const storage = memoryStorage({ [LAYOUT_STORAGE_KEY]: '{not json' });

    assert.equal(readLayout(storage), null);
    assert.equal(storage.getItem(LAYOUT_STORAGE_KEY), null);
  });

  it('clears an entry whose config validates to nothing', () => {
    const storage = memoryStorage({
      [LAYOUT_STORAGE_KEY]: JSON.stringify({
        version: 1,
        monthKey: currentMonthKey(),
        config: { bg: 'red', accent: 'blue' },
      }),
    });

    assert.equal(readLayout(storage), null);
    assert.equal(storage.getItem(LAYOUT_STORAGE_KEY), null);
  });

  it('tolerates unavailable storage', () => {
    const broken = {
      getItem() {
        throw new Error('private mode');
      },
      setItem() {
        throw new Error('private mode');
      },
      removeItem() {
        throw new Error('private mode');
      },
    };

    assert.equal(readLayout(broken), null);
    assert.equal(saveLayout(broken, look), false);
    assert.equal(clearLayout(broken), false);
  });
});

describe('saveLayout', () => {
  it('stores only presentation fields under the versioned key', () => {
    const storage = memoryStorage();
    saveLayout(storage, { ...look, username: 'maja', apiKey: 'secret' });

    const stored = JSON.parse(storage.getItem(LAYOUT_STORAGE_KEY));
    assert.equal(stored.version, 1);
    assert.match(stored.monthKey, /^\d{4}-\d{2}$/);
    assert.equal(stored.config.username, undefined);
    assert.equal(stored.config.apiKey, undefined);
  });

  it('overwrites the previous period on the first save of a new month', () => {
    const storage = memoryStorage();
    saveLayout(storage, look, { now: new Date(2026, 10, 15) });
    saveLayout(storage, { ...look, accent: '#00d9ff' }, { now: new Date(2026, 11, 15) });

    assert.equal(readLayout(storage, { now: new Date(2026, 11, 15) }).accent, '#00d9ff');
    assert.equal(readLayout(storage, { now: new Date(2026, 10, 15) }), null);
  });
});

describe('clearLayout', () => {
  it('removes the key', () => {
    const storage = memoryStorage();
    saveLayout(storage, look);

    assert.equal(clearLayout(storage), true);
    assert.equal(storage.getItem(LAYOUT_STORAGE_KEY), null);
  });
});
