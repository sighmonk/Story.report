import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  WRAPPED_SLIDE_COUNT,
  buildWrappedTypst,
  formatDeckNumber,
  sharePercent,
} from './wrapped-template.js';

const STYLE = {
  fontSpec: '"Inter"',
  secondarySpec: '"Inter"',
  bgColorHex: '#0f0f0f',
  textColor: 'ffffff',
  accentColorHex: '#e8d5a3',
  displayName: 'fixture',
  formatListening: (ms) => `${Math.round(ms / 60000)} min`,
  renderTagCloud: (tags, { height }) =>
    `#block(width: 100%, height: ${height}pt)[${tags.map((tag) => tag.name).join(' ')}]`,
};

function yearSummary(overrides = {}) {
  return {
    year: 2025,
    plays: 12345,
    listeningMs: 3723000,
    listeningEstimated: true,
    uniqueArtists: 320,
    uniqueAlbums: 88,
    uniqueTracks: 1200,
    topArtists: [
      { rank: 1, name: 'Boards of Canada', playcount: 900 },
      { rank: 2, name: 'Autechre', playcount: 600 },
    ],
    topAlbums: [
      { key: 'a', name: 'Music Has the Right to Children', artist: 'Boards of Canada', playcount: 120 },
    ],
    topTracks: [{ key: 't', name: 'Roygbiv', artist: 'Boards of Canada', playcount: 60 }],
    topTags: [
      { name: 'IDM', count: 30 },
      { name: 'ambient', count: 20 },
    ],
    months: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      label: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][index],
      short: 'J',
      count: 100 + index,
      listeningMs: 600000 + index * 1000,
      artists: 20 + index,
    })),
    daily: [{ date: '2025-01-01', weekday: 3, count: 2, level: 1 }],
    hours: new Array(24).fill(0).map((_, hour) => hour),
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    streak: { days: 10, from: '2025-01-01', to: '2025-01-10' },
    busiestDay: { date: '2025-01-01', label: '1 Jan 2025', plays: 40 },
    busiestWeek: { from: '2025-01-06', to: '2025-01-12', label: '6 Jan 2025', count: 120 },
    activeDays: 200,
    averagePerActiveDay: 61.7,
    concentration: 0.42,
    busiestMonth: { label: 'Jan', count: 1500 },
    quietestMonth: { label: 'Feb', count: 200 },
    hourWeekday: {
      rows: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      cols: Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')),
      values: Array.from({ length: 7 }, () => new Array(24).fill(1)),
    },
    hour: { hour: 21, count: 900 },
    weekday: { index: 5, label: 'Friday', count: 200 },
    ...overrides,
  };
}

function pageCount(typst) {
  return typst.split('#pagebreak()').length;
}

describe('buildWrappedTypst', () => {
  it('writes exactly one page per slide', () => {
    const typst = buildWrappedTypst({ summary: yearSummary(), userInfo: { username: 'fixture' } }, STYLE);

    assert.equal(pageCount(typst), WRAPPED_SLIDE_COUNT);
    assert.equal(WRAPPED_SLIDE_COUNT, 11);
  });

  it('renders the year-in-numbers summary and the new monthly series', () => {
    const typst = buildWrappedTypst({ summary: yearSummary() }, STYLE);

    assert.match(typst, /Year in numbers/);
    assert.match(typst, /Your year, at a glance/);
    assert.match(typst, /12,345/);
    assert.match(typst, /Listening time per month/);
    assert.match(typst, /Artists per month/);
    assert.match(typst, /plays in your busiest week/);
  });

  it('renders the discovery slide with suggestions or an honest empty state', () => {
    const withSuggestions = buildWrappedTypst(
      {
        summary: yearSummary(),
        discovery: {
          suggestions: [
            { kind: 'artist', name: 'Nirvana', reason: 'Similar to Radiohead' },
            { kind: 'album', name: 'Bleach', artist: 'Nirvana', year: 1989, reason: 'From Nirvana' },
            { kind: 'track', name: 'Lithium', artist: 'Nirvana', reason: 'Recommended for you' },
          ],
        },
      },
      STYLE
    );
    assert.match(withSuggestions, /What you might like next/);
    assert.match(withSuggestions, /Artist you might like/);
    assert.match(withSuggestions, /Nirvana/);
    assert.match(withSuggestions, /not plays from this year/);

    const empty = buildWrappedTypst({ summary: yearSummary() }, STYLE);
    assert.match(empty, /No suggestions this year/);
  });

  it('escapes the display name inside Typst markup', () => {
    const typst = buildWrappedTypst(
      { summary: yearSummary() },
      { ...STYLE, displayName: 'A#B [C]' }
    );

    assert.match(typst, /A\\#B \\\[C\\\]/);
  });

  it('still renders every slide from an empty summary', () => {
    const typst = buildWrappedTypst({ summary: {} }, STYLE);

    assert.equal(pageCount(typst), WRAPPED_SLIDE_COUNT);
    assert.doesNotMatch(typst, /undefined/);
  });

  it('keeps names as valid Typst strings and tags as escaped markup', () => {
    const typst = buildWrappedTypst(
      {
        summary: yearSummary({
          topArtists: [{ rank: 1, name: 'A "quoted" artist', playcount: 2 }],
          topTags: [{ name: 'synth-pop', count: 3 }],
        }),
      },
      STYLE
    );

    assert.match(typst, /"A \\"quoted\\" artist"/);
    assert.match(typst, /tag-chip\("synth-pop"\)/);
  });
});

describe('formatDeckNumber', () => {
  it('renders grouped numbers and falls back to zero', () => {
    assert.equal(formatDeckNumber(12345), '12,345');
    assert.equal(formatDeckNumber(undefined), '0');
  });
});

describe('sharePercent', () => {
  it('rounds a share and guards a zero total', () => {
    assert.equal(sharePercent(1, 3), '33%');
    assert.equal(sharePercent(3, 0), '0%');
  });
});
