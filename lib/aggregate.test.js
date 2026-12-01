import test from 'node:test';
import assert from 'node:assert/strict';

import { aggregateListeningData } from './aggregate.js';
import { createListen } from './listens.js';

const ROYKSOPP = '1c70a3fc-fa3c-4be1-8b55-c3192db8a884';
const SUNDFOR = 'f3f9e76a-0685-4a9a-97d1-6fa2b50f9fba';
const BOARDS_OF_CANADA = '77e48dc4-11b2-4a96-b8c0-4d6d4b3b4b2f';

function listen(overrides = {}) {
  return createListen({
    listenedAt: 1_700_000_000,
    artist: 'Artist',
    album: 'Album',
    track: 'Track',
    ...overrides,
  });
}

test('groups remixes and features under the first artist MBID', () => {
  const listens = [
    listen({ artist: 'Röyksopp', artistMbids: [ROYKSOPP], track: 'A' }),
    listen({ artist: 'Röyksopp', artistMbids: [ROYKSOPP], track: 'B' }),
    listen({
      artist: 'Röyksopp feat. Susanne Sundfør',
      artistMbids: [ROYKSOPP, SUNDFOR],
      track: 'C',
    }),
  ];

  const result = aggregateListeningData(listens);

  assert.equal(result.uniqueArtists, 1);
  assert.equal(result.topArtists.length, 1);
  assert.equal(result.topArtists[0].name, 'Röyksopp');
  assert.equal(result.topArtists[0].playcount, 3);
  assert.deepEqual(result.topArtists[0].artistMbids, [ROYKSOPP, SUNDFOR]);
});

test('falls back to the name when no MBID is available', () => {
  const listens = [
    listen({ artist: 'Unknown Band', track: 'A' }),
    listen({ artist: 'Unknown Band', track: 'B' }),
  ];

  const result = aggregateListeningData(listens);

  assert.equal(result.uniqueArtists, 1);
  assert.equal(result.topArtists[0].name, 'Unknown Band');
  assert.equal(result.topArtists[0].key, 'Unknown Band');
});

test('derives totals and top items from the listens', () => {
  const listens = [
    listen({ artist: 'A', album: 'First', track: 'One' }),
    listen({ artist: 'A', album: 'First', track: 'One' }),
    listen({ artist: 'A', album: 'Second', track: 'Two' }),
    listen({ artist: 'B', album: 'Third', track: 'Three' }),
  ];

  const result = aggregateListeningData(listens);

  assert.equal(result.monthlyScrobbles, 4);
  assert.equal(result.uniqueArtists, 2);
  assert.equal(result.uniqueAlbums, 3);
  assert.equal(result.uniqueTracks, 3);
  assert.equal(result.topArtists[0].name, 'A');
  assert.equal(result.topArtists[0].playcount, 3);
  assert.equal(result.topAlbum.name, 'First');
  assert.equal(result.topAlbum.artist, 'A');
  assert.equal(result.topAlbum.playcount, 2);
  assert.equal(result.topTrack.name, 'One');
  assert.equal(result.topTrack.playcount, 2);
});

test('top track album is the most common album of that track', () => {
  const listens = [
    listen({ artist: 'A', album: 'Single', track: 'Hit' }),
    listen({ artist: 'A', album: 'Compilation', track: 'Hit' }),
    listen({ artist: 'A', album: 'Compilation', track: 'Hit' }),
  ];

  const result = aggregateListeningData(listens);

  assert.equal(result.topTrack.name, 'Hit');
  assert.equal(result.topTrackAlbumName, 'Compilation');
});

test('tracks without an album do not break the summary', () => {
  const result = aggregateListeningData([
    listen({ artist: 'A', album: null, track: 'Loose' }),
  ]);

  assert.equal(result.uniqueAlbums, 0);
  assert.equal(result.topAlbum, null);
  assert.equal(result.topTrackAlbumName, null);
});

test('merges one artist that arrives with and without an MBID', () => {
  const listens = [
    listen({
      artist: 'Boards of Canada',
      artistMbids: [BOARDS_OF_CANADA],
      album: 'Music Has the Right to Children',
      track: 'Roygbiv',
    }),
    listen({
      artist: 'Boards of Canada',
      album: 'Music Has the Right to Children',
      track: 'Olson',
    }),
  ];

  const result = aggregateListeningData(listens);

  assert.equal(result.uniqueArtists, 1);
  assert.equal(result.topArtists.length, 1);
  assert.equal(result.topArtists[0].name, 'Boards of Canada');
  assert.equal(result.topArtists[0].playcount, 2);
  assert.deepEqual(result.topArtists[0].artistMbids, [BOARDS_OF_CANADA]);
});

test('top artists limit covers the mosaic maximum', () => {
  const listens = Array.from({ length: 12 }, (_, index) =>
    listen({ artist: `Artist ${index}`, track: `Track ${index}` })
  );

  assert.equal(aggregateListeningData(listens).topArtists.length, 10);
  assert.equal(aggregateListeningData(listens, { topArtistsLimit: 3 }).topArtists.length, 3);
});
