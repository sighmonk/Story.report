import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CLOUD_DEFAULTS, layoutCloud, mixHex } from './cloud.js';

function tags(count, { repeat = 10 } = {}) {
  return Array.from({ length: count }, (_, index) => ({
    name: `tag ${index + 1}`.padEnd(repeat, 'x'),
    count: 100 - index * 3,
  }));
}

function rowWidth(row) {
  return row.words.reduce((sum, word) => {
    const glyphs = [...word.name].length * 0.54 * word.size + 0.9 * word.size;
    return sum + glyphs;
  }, 0) + (row.words.length - 1) * CLOUD_DEFAULTS.gap;
}

describe('layoutCloud', () => {
  it('keeps 30 tags inside the height and width budget', () => {
    const { rows, height } = layoutCloud(tags(30));
    assert.ok(rows.length > 0);
    assert.ok(height <= CLOUD_DEFAULTS.maxHeight, `height ${height}`);
    for (const row of rows) {
      assert.ok(rowWidth(row) <= CLOUD_DEFAULTS.width + 1, `row width ${rowWidth(row)}`);
    }
  });

  it('starts with the heaviest tag and keeps the rank order', () => {
    const input = tags(12);
    const { rows } = layoutCloud(input);
    const ordered = rows.flatMap((row) => row.words.map((word) => word.name));
    assert.deepEqual(ordered, input.map((tag) => tag.name));
    assert.equal(rows[0].words[0].name, input[0].name);
    assert.ok(rows[0].words[0].size > rows.at(-1).words.at(-1).size);
  });

  it('shrinks the type when long words would overflow', () => {
    const short = layoutCloud(tags(8, { repeat: 6 }));
    const long = layoutCloud(tags(8, { repeat: 40 }));
    assert.ok(long.rows[0].words[0].size < short.rows[0].words[0].size);
    assert.ok(long.height <= CLOUD_DEFAULTS.maxHeight);
  });

  it('returns nothing for empty, invalid or zero-weight input', () => {
    assert.deepEqual(layoutCloud([]), { rows: [], height: 0 });
    assert.deepEqual(layoutCloud(null), { rows: [], height: 0 });
    assert.deepEqual(layoutCloud([{ name: '', count: 4 }, { name: 'ambient', count: 0 }]), {
      rows: [],
      height: 0,
    });
  });

  it('caps the word count and tolerates equal weights', () => {
    const flat = Array.from({ length: 50 }, (_, index) => ({ name: `tag ${index}`, count: 7 }));
    const { rows } = layoutCloud(flat);
    const drawn = rows.flatMap((row) => row.words);
    assert.ok(drawn.length <= CLOUD_DEFAULTS.maxWords);
    assert.equal(new Set(drawn.map((word) => word.size)).size, 1);
  });
});

describe('mixHex', () => {
  it('mixes toward the background and clamps', () => {
    assert.equal(mixHex('#e8d5a3', '#0f0f0f', 0), '#e8d5a3');
    assert.equal(mixHex('#e8d5a3', '#0f0f0f', 1), '#0f0f0f');
    assert.equal(mixHex('#ffffff', '#000000', 0.5), '#808080');
    assert.equal(mixHex('nope', '#0f0f0f', 0.5), 'nope');
  });
});
