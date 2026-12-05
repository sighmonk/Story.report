import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SPOTIFY_IMPORT_VERSION,
  buildImportPayload,
  listenFromTuple,
  readImportPayload,
  sortListens,
  spotifyStreamToListen,
  spotifyTimestamp,
} from './spotify-history.js';

const STREAM = {
  ts: '2024-03-01T20:15:00Z',
  ms_played: 180_000,
  master_metadata_track_name: 'Some Resolve',
  master_metadata_album_artist_name: 'Röyksopp',
  master_metadata_album_album_name: 'Profound Mysteries II',
};

test('maps an extended stream onto a normalised listen', () => {
  const listen = spotifyStreamToListen(STREAM);

  assert.equal(listen.listenedAt, Date.parse(STREAM.ts));
  assert.equal(listen.artist, 'Röyksopp');
  assert.equal(listen.album, 'Profound Mysteries II');
  assert.equal(listen.track, 'Some Resolve');
  assert.equal(listen.durationMs, 180_000);
});

test('reads the legacy streaming history shape, in local time', () => {
  const listen = spotifyStreamToListen({
    endTime: '2020-01-01 12:00',
    artistName: 'A',
    trackName: 'T',
    msPlayed: 200_000,
  });

  assert.equal(listen.listenedAt, new Date(2020, 0, 1, 12, 0, 0).getTime());
  assert.equal(listen.album, null);
});

test('skips skips and podcast episodes', () => {
  assert.equal(spotifyStreamToListen({ ...STREAM, ms_played: 29_999 }), null);
  assert.equal(spotifyStreamToListen({ ...STREAM, episode_name: 'An episode' }), null);
  assert.equal(spotifyStreamToListen({ ...STREAM, master_metadata_track_name: '' }), null);
});

test('parses both timestamp shapes', () => {
  assert.equal(spotifyTimestamp('2024-03-01T20:15:00Z'), Date.parse('2024-03-01T20:15:00Z'));
  assert.equal(spotifyTimestamp(1_700_000_000), 1_700_000_000_000);
  assert.equal(spotifyTimestamp(1_700_000_000_000), 1_700_000_000_000);
});

test('sorts and deduplicates the compact payload', () => {
  const listens = [STREAM, STREAM, { ...STREAM, ts: '2024-03-01T19:00:00Z' }]
    .map(spotifyStreamToListen)
    .filter(Boolean);

  assert.equal(sortListens(listens).length, 2);

  const payload = buildImportPayload(listens);
  assert.equal(payload.version, SPOTIFY_IMPORT_VERSION);
  assert.equal(payload.count, 2);
  assert.equal(payload.listens[0][0] < payload.listens[1][0], true);
});

test('rebuilds a listen from its tuple and rejects a broken one', () => {
  assert.equal(listenFromTuple([Date.now(), 'A', null, 'T', 30_000]).track, 'T');
  assert.equal(listenFromTuple(['nope', 'A', null, 'T']), null);
  assert.equal(listenFromTuple(null), null);
});

test('validates an uploaded payload and its range', () => {
  const result = readImportPayload({
    version: SPOTIFY_IMPORT_VERSION,
    label: 'Spotify export',
    listens: [
      [Date.parse('2024-03-01T20:15:00Z'), 'A', 'Album', 'T', 180_000],
      [Date.parse('2024-04-01T20:15:00Z'), 'B', null, 'U', 180_000],
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.body.count, 2);
  assert.equal(result.body.label, 'Spotify export');
  assert.equal(result.body.from, '2024-03-01T20:15:00.000Z');
});

test('rejects an unknown version or an empty import', () => {
  assert.equal(readImportPayload({ version: 99, listens: [] }).ok, false);
  assert.equal(readImportPayload({ version: SPOTIFY_IMPORT_VERSION, listens: [] }).ok, false);
  assert.equal(readImportPayload({ version: SPOTIFY_IMPORT_VERSION, listens: 'nope' }).ok, false);
});
