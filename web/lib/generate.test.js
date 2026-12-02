import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { decideForceFetch, requiresDataFetch } from './generate.js';

const base = {
  forceFetch: false,
  hasReportJson: true,
  from: '',
  to: '',
  previousUsername: 'maja',
  previousSource: 'listenbrainz',
  username: 'maja',
  source: 'listenbrainz',
};

describe('requiresDataFetch', () => {
  const account = { source: 'listenbrainz', username: 'maja', customDateRange: false, from: '', to: '' };

  it('ignores presentation-only changes', () => {
    assert.equal(requiresDataFetch(account, { ...account, font: 'Lora', bg: '#101010', wordCloudTagCount: 40 }), false);
    assert.equal(requiresDataFetch(account, { ...account }), false);
  });

  it('needs a fetch when the period changes', () => {
    const october = { ...account, customDateRange: true, from: '2026-10-01', to: '2026-10-31' };
    const november = { ...account, customDateRange: true, from: '2026-11-01', to: '2026-11-30' };
    assert.equal(requiresDataFetch(october, november), true);
    assert.equal(requiresDataFetch(account, october), true);
  });

  it('needs a fetch when the account or source changes', () => {
    assert.equal(requiresDataFetch(account, { ...account, username: 'someone-else' }), true);
    assert.equal(requiresDataFetch(account, { ...account, username: ' maja ' }), false);
    assert.equal(requiresDataFetch(account, { ...account, source: 'lastfm' }), true);
  });
});

describe('decideForceFetch', () => {
  it('reuses the cached report for a colour-only change', () => {
    assert.equal(decideForceFetch(base), false);
  });

  it('forces a fetch when the visitor asked for one', () => {
    assert.equal(decideForceFetch({ ...base, forceFetch: true }), true);
  });

  // Retention can remove report.json while run.json survives; reusing the run
  // must then not silently render nothing.
  it('forces a fetch when report.json is missing', () => {
    assert.equal(decideForceFetch({ ...base, hasReportJson: false }), true);
  });

  it('forces a fetch when the period differs from the cached one', () => {
    const november = { from: '2026-11-01', to: '2026-11-30' };

    // First render for that month: the cached report belongs to another range.
    assert.equal(decideForceFetch({ ...base, ...november }), true);
    assert.equal(decideForceFetch({ ...base, ...november, previousFrom: '', previousTo: '' }), true);
    // A module/colour change keeps the same range: re-render from the cache.
    assert.equal(
      decideForceFetch({ ...base, ...november, previousFrom: '2026-11-01', previousTo: '2026-11-30' }),
      false
    );
    // Same month selected again is the same range, not a new one.
    assert.equal(
      decideForceFetch({ ...base, ...november, previousFrom: ' 2026-11-01 ', previousTo: '2026-11-30 ' }),
      false
    );
    // A different month (or clearing back to the default month) fetches again.
    assert.equal(
      decideForceFetch({ ...base, from: '2026-10-01', to: '2026-10-31', previousFrom: '2026-11-01', previousTo: '2026-11-30' }),
      true
    );
    assert.equal(
      decideForceFetch({ ...base, previousFrom: '2026-11-01', previousTo: '2026-11-30' }),
      true
    );
  });

  it('forces a fetch when the account changed', () => {
    assert.equal(decideForceFetch({ ...base, username: 'someone-else' }), true);
    assert.equal(decideForceFetch({ ...base, previousUsername: null }), true);
  });

  it('forces a fetch when the source changed', () => {
    assert.equal(decideForceFetch({ ...base, source: 'lastfm' }), true);
    assert.equal(decideForceFetch({ ...base, previousSource: null }), true);
  });
});
