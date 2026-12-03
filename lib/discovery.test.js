import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  TOP_ARTIST_EXCLUSION,
  artistPlayLimit,
  buildDiscovery,
  normalizeEntityName,
  selectAlbumSuggestion,
  selectArtistSuggestion,
  selectTrackSuggestion,
} from './discovery.js';

function listen(overrides = {}) {
  return {
    artist: 'Radiohead',
    artistMbids: ['radiohead-mbid'],
    album: 'Pablo Honey',
    track: 'Creep',
    trackMbid: 'creep-mbid',
    ...overrides,
  };
}

describe('artistPlayLimit', () => {
  it('is at least three plays and two percent of the range', () => {
    assert.equal(artistPlayLimit(0), 3);
    assert.equal(artistPlayLimit(100), 3);
    assert.equal(artistPlayLimit(500), 10);
  });
});

describe('normalizeEntityName', () => {
  it('folds case, accents and punctuation', () => {
    assert.equal(normalizeEntityName('  Björk  '), 'bjork');
    assert.equal(normalizeEntityName('Sigur Rós'), 'sigur ros');
    assert.equal(normalizeEntityName('AC/DC'), 'ac dc');
  });
});

describe('selectArtistSuggestion', () => {
  const topArtists = Array.from({ length: TOP_ARTIST_EXCLUSION }, (_, index) => ({
    name: `Top ${index}`,
    artistMbids: [`top-${index}`],
  }));

  it('skips the top 20 artists by name and by MBID', () => {
    const picked = selectArtistSuggestion({
      candidates: [
        { name: 'Top 3', artistMbid: 'other' },
        { name: 'Renamed', artistMbid: 'top-7' },
        { name: 'Nirvana', artistMbid: 'nirvana' },
      ],
      listens: [listen()],
      topArtists,
      plays: 60,
    });

    assert.equal(picked.name, 'Nirvana');
    assert.equal(picked.reason, 'Similar to your top artists');
  });

  it('drops artists at or above the play threshold and prefers zero plays', () => {
    const picked = selectArtistSuggestion({
      candidates: [
        { name: 'Two plays', artistMbid: 'two', score: 100 },
        { name: 'Never played', artistMbid: 'zero', score: 5, seed: 'Radiohead' },
        { name: 'Too many', artistMbid: 'many', score: 999 },
      ],
      listens: [
        listen(),
        listen({ artist: 'Two plays' }),
        listen({ artist: 'Two plays' }),
        listen({ artist: 'Too many' }),
        listen({ artist: 'Too many' }),
        listen({ artist: 'Too many' }),
      ],
      topArtists: [],
      plays: 6,
    });

    assert.equal(picked.name, 'Never played');
    assert.equal(picked.plays, 0);
    assert.equal(picked.reason, 'Similar to Radiohead');
  });

  it('returns null when every candidate is excluded', () => {
    assert.equal(
      selectArtistSuggestion({
        candidates: [{ name: 'Top 1', artistMbid: 'top-1' }],
        listens: [listen()],
        topArtists,
        plays: 10,
      }),
      null
    );
  });
});

describe('selectAlbumSuggestion', () => {
  it('skips releases already played in the range or listed in the top albums', () => {
    const picked = selectAlbumSuggestion({
      candidates: [
        { name: 'Pablo Honey', artist: 'Radiohead', year: 1993 },
        { name: 'The Bends', artist: 'Radiohead', year: 1995 },
        { name: 'Bleach', artist: 'Nirvana', year: 1989, imageUrl: 'https://img/bleach.jpg' },
      ],
      listens: [listen()],
      topAlbums: [{ name: 'The Bends', artist: 'Radiohead' }],
    });

    assert.equal(picked.name, 'Bleach');
    assert.equal(picked.year, 1989);
    assert.equal(picked.reason, 'From Nirvana');
  });

  it('matches a played album by name even under a different credit', () => {
    assert.equal(
      selectAlbumSuggestion({
        candidates: [{ name: 'the bends', artist: 'Radiohead feat. Someone' }],
        listens: [],
        topAlbums: [{ name: 'The Bends', artist: 'Radiohead' }],
      }),
      null
    );
  });
});

describe('selectTrackSuggestion', () => {
  it('skips recordings already played, by MBID or by normalised artist and title', () => {
    const picked = selectTrackSuggestion({
      candidates: [
        { name: 'Creep', artist: 'Radiohead', recordingMbid: 'other-mbid' },
        { name: 'Something else', artist: 'Radiohead', recordingMbid: 'creep-mbid' },
        { name: 'About a Girl', artist: 'Nirvana', recordingMbid: 'about-a-girl' },
      ],
      listens: [listen()],
    });

    assert.equal(picked.name, 'About a Girl');
    assert.equal(picked.reason, 'Recommended for you');
  });
});

describe('buildDiscovery', () => {
  const aggregate = {
    topArtists: [{ name: 'Radiohead', artistMbids: ['radiohead-mbid'], playcount: 40 }],
    topAlbums: [{ name: 'Pablo Honey', artist: 'Radiohead' }],
  };
  const listens = [listen(), listen(), listen()];

  it('fills all three slots from the optional adapter methods', async () => {
    const discovery = await buildDiscovery({
      aggregate,
      listens,
      source: {
        getSimilarArtists: async ({ seeds }) => {
          assert.equal(seeds[0].artistMbid, 'radiohead-mbid');
          return [{ name: 'Nirvana', artistMbid: 'nirvana', score: 10, seed: 'Radiohead' }];
        },
        getArtistArtwork: async () => ['https://img/nirvana.jpg'],
        getArtistAlbums: async () => [
          { name: 'Bleach', artist: 'Nirvana', year: 1989, imageUrl: 'https://img/bleach.jpg' },
        ],
        getRecommendedTracks: async () => [{ recordingMbid: 'about-a-girl', score: 1 }],
        getRecordingMetadata: async () => [
          {
            recordingMbid: 'about-a-girl',
            name: 'About a Girl',
            artist: 'Nirvana',
            imageUrl: 'https://img/bleach.jpg',
          },
        ],
      },
    });

    assert.deepEqual(
      discovery.suggestions.map((entry) => entry.kind),
      ['artist', 'album', 'track']
    );
    assert.equal(discovery.suggestions[0].imageUrl, 'https://img/nirvana.jpg');
    assert.equal(discovery.suggestions[1].name, 'Bleach');
    assert.equal(discovery.suggestions[2].name, 'About a Girl');
  });

  it('falls back to radio when collaborative filtering has nothing', async () => {
    const discovery = await buildDiscovery({
      aggregate,
      listens,
      source: {
        getSimilarArtists: async () => [],
        getRecommendedTracks: async () => [],
        getRadioRecordings: async () => [{ recordingMbid: 'lithium', totalListenCount: 40 }],
        getRecordingMetadata: async () => [
          { recordingMbid: 'lithium', name: 'Lithium', artist: 'Nirvana' },
        ],
      },
    });

    assert.equal(discovery.suggestions.length, 1);
    assert.equal(discovery.suggestions[0].reason, 'Like Radiohead');
  });

  it('tries radio when every recommendation was already played', async () => {
    const discovery = await buildDiscovery({
      aggregate,
      listens,
      source: {
        getSimilarArtists: async () => [],
        getRecommendedTracks: async () => [{ recordingMbid: 'creep-mbid', score: 1 }],
        getRecordingMetadata: async ({ mbids }) =>
          mbids.includes('creep-mbid')
            ? [{ recordingMbid: 'creep-mbid', name: 'Creep', artist: 'Radiohead' }]
            : [{ recordingMbid: 'lithium', name: 'Lithium', artist: 'Nirvana' }],
        getRadioRecordings: async () => [{ recordingMbid: 'lithium', totalListenCount: 40 }],
      },
    });

    assert.equal(discovery.suggestions.length, 1);
    assert.equal(discovery.suggestions[0].name, 'Lithium');
    assert.equal(discovery.suggestions[0].reason, 'Like Radiohead');
  });

  it('drops only the slot whose method fails', async () => {
    const discovery = await buildDiscovery({
      aggregate,
      listens,
      source: {
        getSimilarArtists: async () => [
          { name: 'Nirvana', artistMbid: 'nirvana', score: 2, seed: 'Radiohead' },
        ],
        getArtistAlbums: async () => {
          throw new Error('Deezer is down');
        },
        getRecommendedTracks: async () => {
          throw new Error('CF is down');
        },
      },
    });

    assert.deepEqual(
      discovery.suggestions.map((entry) => entry.kind),
      ['artist']
    );
  });

  it('hides the block for a source without the discovery methods', async () => {
    assert.equal(await buildDiscovery({ aggregate, listens, source: {} }), null);
    assert.equal(await buildDiscovery({ aggregate, listens, source: null }), null);
  });
});
