import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { albumArtwork, artistArtwork, hashText, slug, trackArtwork } from './artwork.mjs';

const ENTITIES = ['Velvet Harbour', 'Nocturne Atlas', 'Mira Sol', 'Glass Orchard'];

describe('showcase artwork', () => {
  it('is deterministic for the same name', () => {
    assert.equal(artistArtwork('Velvet Harbour'), artistArtwork('Velvet Harbour'));
    assert.equal(albumArtwork('Harbour Lights'), albumArtwork('Harbour Lights'));
    assert.equal(trackArtwork('Tidewater'), trackArtwork('Tidewater'));
  });

  it('gives every name its own picture', () => {
    const tiles = ENTITIES.map((name) => artistArtwork(name));
    assert.equal(new Set(tiles).size, ENTITIES.length);
    const covers = ENTITIES.map((name) => albumArtwork(name));
    assert.equal(new Set(covers).size, ENTITIES.length);
  });

  it('renders without text and without external references', () => {
    for (const svg of [artistArtwork('Velvet Harbour'), albumArtwork('Harbour Lights'), trackArtwork('Tidewater')]) {
      assert.doesNotMatch(svg, /<text|<image|href=/);
      assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    }
  });

  it('hashes to a stable 32-bit seed and slugs names for filenames', () => {
    assert.equal(hashText('Velvet Harbour'), hashText('Velvet Harbour'));
    assert.notEqual(hashText('Velvet Harbour'), hashText('Mira Sol'));
    assert.equal(slug('Velvet Harbour'), 'velvet-harbour');
    assert.equal(slug('《低》'), '');
  });
});
