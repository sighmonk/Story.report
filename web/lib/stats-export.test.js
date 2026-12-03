import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  exportFilename,
  statsChartSvg,
  statsTableCsv,
  toCsv,
} from './stats-export.js';

const STATS = {
  topArtists: [
    { rank: 1, name: 'Boards of Canada', playcount: 42, share: 0.42 },
    { rank: 2, name: 'A, B "quoted"', playcount: 18, share: 0.18 },
  ],
  topAlbums: [{ rank: 1, name: 'Music Has the Right', artist: 'Boards of Canada', playcount: 20, share: 0.2 }],
  topTracks: [{ rank: 1, name: 'Roygbiv', artist: 'Boards of Canada', playcount: 9, share: 0.09 }],
  perDay: [
    { date: '2026-11-01', count: 4 },
    { date: '2026-11-02', count: 0 },
  ],
  cumulative: [
    { date: '2026-11-01', count: 4, cumulative: 4 },
    { date: '2026-11-02', count: 0, cumulative: 4 },
  ],
  hours: Array.from({ length: 24 }, (_, hour) => ({ hour, label: `${String(hour).padStart(2, '0')}:00`, count: hour })),
  weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((short) => ({ short, count: 3 })),
  tagBars: [
    { name: 'ambient', count: 9 },
    { name: 'idm', count: 4 },
  ],
  hourWeekday: {
    rows: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((short, index) => ({
      weekday: index === 6 ? 0 : index + 1,
      short,
      label: short,
    })),
    cells: [{ weekday: 1, hour: 9, count: 4, level: 4 }],
  },
};

describe('stats export', () => {
  it('quotes CSV cells containing commas, quotes or newlines', () => {
    assert.equal(toCsv(['a', 'b'], [{ a: 'x,y', b: 'say "hi"' }]), 'a,b\n"x,y","say ""hi"""\n');
  });

  it('exports the top tables and per-day rows', () => {
    const artists = statsTableCsv(STATS, 'topArtists');
    assert.match(artists, /^rank,name,artist,plays,share_percent/);
    assert.match(artists, /Boards of Canada/);
    assert.match(artists, /"A, B ""quoted"""/);
    assert.match(statsTableCsv(STATS, 'perDay'), /date,plays\n2026-11-01,4/);
  });

  it('builds bar and line SVGs with accessible titles', () => {
    const hours = statsChartSvg(STATS, null, 'hours');
    assert.match(hours, /<title id="title">Plays by hour<\/title>/);
    assert.match(hours, /<desc id="desc">/);
    assert.equal((hours.match(/<rect /g) || []).length, 25);

    const cumulative = statsChartSvg(STATS, null, 'cumulative');
    assert.match(cumulative, /<title id="title">Cumulative plays<\/title>/);
    assert.match(cumulative, /<path d="M/);

    const matrix = statsChartSvg(STATS, null, 'matrix');
    assert.match(matrix, /<title id="title">Hour by weekday<\/title>/);
    assert.match(matrix, /Mon 09:00 — 4 plays/);

    const genres = statsChartSvg(STATS, null, 'genres');
    assert.match(genres, /<title id="title">Genres<\/title>/);
    assert.match(genres, /ambient/);

    const heatmap = statsChartSvg(STATS, null, 'heatmap');
    assert.match(heatmap, /<title id="title">Plays per day<\/title>/);
    assert.equal(statsChartSvg(STATS, null, 'unknown'), null);
  });

  it('names downloads from the range', () => {
    assert.equal(
      exportFilename({ name: 'topArtists', from: '2026-11-01', to: '2026-11-30', extension: 'csv' }),
      'story-report-topArtists-2026-11-01_2026-11-30.csv'
    );
  });
});
