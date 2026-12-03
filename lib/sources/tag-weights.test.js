import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { combineTagWeights, normalizeTag } from './tag-weights.js';

describe('normalizeTag', () => {
  it('reads the vote count from a MusicBrainz or Last.fm tag', () => {
    assert.deepEqual(normalizeTag({ name: 'acid jazz', count: 11 }), { name: 'acid jazz', weight: 11 });
    assert.deepEqual(normalizeTag({ name: 'funk', weight: 6 }), { name: 'funk', weight: 6 });
    assert.deepEqual(normalizeTag('  disco '), { name: 'disco', weight: 1 });
    assert.deepEqual(normalizeTag({ name: 'house', count: 0 }), { name: 'house', weight: 1 });
  });

  it('drops a tag without a name', () => {
    assert.equal(normalizeTag({ count: 4 }), null);
    assert.equal(normalizeTag('   '), null);
    assert.equal(normalizeTag(null), null);
  });
});

describe('combineTagWeights', () => {
  it('lets a stronger tag beat a weaker one inside the same artist', () => {
    const ranked = combineTagWeights([
      { name: 'Jamiroquai', playcount: 100, tags: [
        { name: 'acid jazz', weight: 11 },
        { name: 'funk', weight: 6 },
        { name: 'disco', weight: 1 },
      ] },
    ]);
    assert.deepEqual(ranked.map((tag) => tag.name), ['acid jazz', 'funk', 'disco']);
    assert.equal(ranked[0].count, 100);
    assert.ok(ranked[0].count > ranked[1].count && ranked[1].count > ranked[2].count);
  });

  it('ranks the artist whose tag has more votes first when the plays are equal', () => {
    const ranked = combineTagWeights([
      { name: 'A', playcount: 50, tags: [{ name: 'house', weight: 2 }] },
      { name: 'B', playcount: 50, tags: [{ name: 'ambient', weight: 9 }] },
    ]);
    assert.deepEqual(ranked.map((tag) => tag.name), ['ambient', 'house']);
  });

  it('keeps the artist playcount as the primary signal', () => {
    const ranked = combineTagWeights([
      { name: 'Small', playcount: 10, tags: [{ name: 'acid jazz', weight: 10 }] },
      { name: 'Big', playcount: 1000, tags: [{ name: 'funk', weight: 1 }] },
    ]);
    assert.deepEqual(ranked.map((tag) => tag.name), ['funk', 'acid jazz']);
  });

  it('adds the same tag from several artists and accepts plain names', () => {
    const ranked = combineTagWeights([
      { name: 'A', playcount: 10, tags: ['house', 'disco'] },
      { name: 'B', playcount: 20, tags: ['house'] },
    ]);
    assert.equal(ranked[0].name, 'house');
    assert.equal(ranked[0].count, 30);
  });

  it('uses a playcount map when given and survives an empty input', () => {
    const ranked = combineTagWeights(
      [{ name: 'A', tags: ['house'] }],
      new Map([['A', 7]])
    );
    assert.equal(ranked[0].count, 7);
    assert.deepEqual(combineTagWeights([]), []);
    assert.deepEqual(combineTagWeights(null), []);
  });

  it('carries the genre or tag kind through', () => {
    const ranked = combineTagWeights([
      {
        name: 'A',
        playcount: 10,
        tags: [
          { name: 'hip hop', weight: 10, kind: 'genre' },
          { name: 'ofwgkta', weight: 5, kind: 'tag' },
        ],
      },
    ]);
    assert.deepEqual(
      ranked.map((tag) => [tag.name, tag.kind]),
      [
        ['hip hop', 'genre'],
        ['ofwgkta', 'tag'],
      ]
    );
  });
});
