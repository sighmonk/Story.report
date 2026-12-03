import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  deezerUrl,
  entityLinks,
  lastfmUrl,
  musicbrainzUrl,
  profileUrl,
  tagUrl,
} from './music-links.js';

describe('lastfmUrl', () => {
  it('addresses artists, albums and tracks with + for spaces', () => {
    assert.equal(lastfmUrl('artist', { name: 'Boards of Canada' }), 'https://www.last.fm/music/Boards+of+Canada');
    assert.equal(
      lastfmUrl('album', { artist: 'Boards of Canada', name: 'Music Has the Right to Children' }),
      'https://www.last.fm/music/Boards+of+Canada/Music+Has+the+Right+to+Children'
    );
    assert.equal(
      lastfmUrl('track', { artist: 'Boards of Canada', name: 'Roygbiv' }),
      'https://www.last.fm/music/Boards+of+Canada/_/Roygbiv'
    );
  });

  it('escapes a literal plus and an ampersand', () => {
    assert.equal(lastfmUrl('artist', { name: 'A+B' }), 'https://www.last.fm/music/A%2BB');
    assert.equal(lastfmUrl('artist', { name: 'Simon & Garfunkel' }), 'https://www.last.fm/music/Simon+%26+Garfunkel');
  });

  it('refuses an album or track without an artist, and an unknown kind', () => {
    assert.equal(lastfmUrl('album', { name: 'Homogenic' }), null);
    assert.equal(lastfmUrl('track', { artist: 'Björk', name: '   ' }), null);
    assert.equal(lastfmUrl('playlist', { name: 'Mix' }), null);
  });
});

describe('deezerUrl', () => {
  it('prefers the exact entity page', () => {
    assert.equal(deezerUrl('artist', { name: 'Björk', deezerId: 1234 }), 'https://www.deezer.com/artist/1234');
    assert.equal(deezerUrl('track', { name: 'Jóga', deezerId: '99' }), 'https://www.deezer.com/track/99');
  });

  it('falls back to a search that includes the artist', () => {
    assert.equal(
      deezerUrl('track', { artist: 'Björk', name: 'Jóga' }),
      'https://www.deezer.com/search/Bj%C3%B6rk%20J%C3%B3ga'
    );
    assert.equal(deezerUrl('artist', { name: '' }), null);
  });
});

describe('musicbrainzUrl', () => {
  it('maps albums to releases and tracks to recordings', () => {
    assert.equal(musicbrainzUrl('artist', 'abc-1'), 'https://musicbrainz.org/artist/abc-1');
    assert.equal(musicbrainzUrl('album', 'abc-2'), 'https://musicbrainz.org/release/abc-2');
    assert.equal(musicbrainzUrl('track', 'abc-3'), 'https://musicbrainz.org/recording/abc-3');
  });

  it('returns null without an MBID', () => {
    assert.equal(musicbrainzUrl('track', ''), null);
    assert.equal(musicbrainzUrl('track', null), null);
  });
});

describe('entityLinks', () => {
  it('links every row to Deezer plus MusicBrainz when an MBID exists', () => {
    const links = entityLinks('album', { artist: 'Björk', name: 'Homogenic', mbid: 'rel-1' });
    assert.deepEqual(
      links.map((link) => [link.service, link.href]),
      [
        ['deezer', 'https://www.deezer.com/search/Bj%C3%B6rk%20Homogenic'],
        ['musicbrainz', 'https://musicbrainz.org/release/rel-1'],
      ]
    );
    assert.equal(links[0].title, 'Open Homogenic on Deezer');
  });

  it('falls back to the Last.fm page when the row has no MBID', () => {
    const links = entityLinks('artist', { name: 'Boards of Canada' });
    assert.deepEqual(
      links.map((link) => link.service),
      ['deezer', 'lastfm']
    );
    assert.equal(links[1].href, 'https://www.last.fm/music/Boards+of+Canada');
  });

  it('uses the exact Deezer page when an id is present', () => {
    const links = entityLinks('artist', { name: 'Björk', deezerId: 7, mbid: 'mb-7' });
    assert.equal(links[0].href, 'https://www.deezer.com/artist/7');
    assert.equal(links[1].href, 'https://musicbrainz.org/artist/mb-7');
  });

  it('returns nothing for a nameless row or an unknown kind', () => {
    assert.deepEqual(entityLinks('track', { artist: 'Björk' }), []);
    assert.deepEqual(entityLinks('genre', { name: 'Ambient' }), []);
  });
});

describe('profileUrl', () => {
  it('points at the listener on the selected source', () => {
    assert.equal(profileUrl('listenbrainz', 'maja'), 'https://listenbrainz.org/user/maja/');
    assert.equal(profileUrl('lastfm', 'dj maja'), 'https://www.last.fm/user/dj%20maja');
  });

  it('returns null for an unknown source or an empty username', () => {
    assert.equal(profileUrl('spotify', 'maja'), null);
    assert.equal(profileUrl('lastfm', '  '), null);
  });
});

describe('tagUrl', () => {
  it('points at the MusicBrainz tag page', () => {
    assert.equal(tagUrl('acid jazz'), 'https://musicbrainz.org/tag/acid%20jazz');
    assert.equal(tagUrl('r&b'), 'https://musicbrainz.org/tag/r%26b');
    assert.equal(tagUrl('  synthpop '), 'https://musicbrainz.org/tag/synthpop');
  });

  it('returns null without a name', () => {
    assert.equal(tagUrl(''), null);
    assert.equal(tagUrl(null), null);
  });
});
