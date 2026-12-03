import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { albumCoverSources, findAlbumListens, normalizeAlbumKey } from './report-albums.mjs';

const LISTENS = [
  { artist: 'Hoshii', album: 'HER NAME WAS YUMI (DELUXE)', artworkUrl: 'https://caa/yumi', albumMbid: 'aaa' },
  { artist: 'Hoshii', album: 'her name was yumi (deluxe)', artworkUrl: null, albumMbid: null },
  { artist: 'Afro Kolektyw', album: 'Płyta pilśniowa', artworkUrl: null, albumMbid: 'bbb' },
  { artist: 'Unda', album: 'Budka Surfera', artworkUrl: null, albumMbid: null },
];

describe('showcase album lookup', () => {
  it('normalizes case, spacing and diacritics', () => {
    assert.equal(normalizeAlbumKey('  Płyta   Pilśniowa '), 'plyta pilsniowa');
    assert.equal(normalizeAlbumKey(null), '');
  });

  it('matches the album regardless of how the provider cased it', () => {
    const matches = findAlbumListens(LISTENS, {
      artist: 'hoshii',
      album: 'Her Name Was Yumi (Deluxe)',
    });
    assert.equal(matches.length, 2);
  });

  it('prefers the artwork carried by the listens, then the release MBID', () => {
    assert.deepEqual(
      albumCoverSources(LISTENS, { artist: 'Hoshii', album: 'Her Name Was Yumi (Deluxe)' }),
      { artworkUrl: 'https://caa/yumi', albumMbid: 'aaa', plays: 2 }
    );
    assert.deepEqual(
      albumCoverSources(LISTENS, { artist: 'Afro Kolektyw', album: 'Płyta pilśniowa' }),
      { artworkUrl: null, albumMbid: 'bbb', plays: 1 }
    );
  });

  it('returns empty sources for an album outside the range', () => {
    assert.deepEqual(
      albumCoverSources(LISTENS, { artist: 'Nobody', album: 'Nothing' }),
      { artworkUrl: null, albumMbid: null, plays: 0 }
    );
  });
});
