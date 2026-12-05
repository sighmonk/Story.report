import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';

import {
  buildPayloadFromFiles,
  buildPayloadFromStreams,
  isSpotifyHistoryFile,
} from './spotify-export.js';
import { SPOTIFY_MAX_LISTENS, readImportPayload } from '../../lib/spotify-history.js';

function extended(ts, track, artist, msPlayed = 200_000) {
  return {
    ts,
    platform: 'windows',
    ms_played: msPlayed,
    master_metadata_track_name: track,
    master_metadata_album_artist_name: artist,
    master_metadata_album_album_name: 'An Album',
    spotify_track_uri: `spotify:track:${track}`,
  };
}

function spotifyFile(entries) {
  return {
    name: 'my_spotify_data.zip',
    arrayBuffer: async () => zipSync(entries).buffer,
  };
}

test('recognises both streaming history file names and skips video', () => {
  assert.equal(isSpotifyHistoryFile('Spotify Account Data/StreamingHistory0.json'), true);
  assert.equal(isSpotifyHistoryFile('Spotify Extended Streaming History/Streaming_History_Audio_2021_2022.json'), true);
  assert.equal(isSpotifyHistoryFile('Spotify Extended Streaming History/Streaming_History_Video_2021.json'), false);
  assert.equal(isSpotifyHistoryFile('Spotify Account Data/StreamingHistory_podcast_0.json'), false);
  assert.equal(isSpotifyHistoryFile('Spotify Account Data/Playlist1.json'), false);
});

test('compacts streams, drops skips and keeps the newest plays', () => {
  const { payload, stats } = buildPayloadFromStreams([
    extended('2024-05-01T10:00:00Z', 'One', 'Artist'),
    extended('2024-05-01T10:05:00Z', 'Skipped', 'Artist', 5_000),
    { ts: '2024-05-01T10:10:00Z', ms_played: 120_000, episode_name: 'A podcast' },
  ]);

  assert.equal(stats.total, 1);
  assert.equal(stats.skipped, 2);
  assert.equal(payload.listens.length, 1);
  assert.deepEqual(payload.listens[0].slice(1, 4), ['Artist', 'An Album', 'One']);
});

test('reads the extended history out of a ZIP and ignores other files', async () => {
  const file = spotifyFile({
    'Spotify Extended Streaming History/Streaming_History_Audio_2023.json': strToU8(
      JSON.stringify([extended('2023-02-01T00:00:00Z', 'Two', 'Other')])
    ),
    'Spotify Extended Streaming History/Streaming_History_Video_2023.json': strToU8(
      JSON.stringify([extended('2023-02-02T00:00:00Z', 'Video', 'Other')])
    ),
    'Spotify Account Data/Playlist1.json': strToU8(JSON.stringify({ playlists: [] })),
  });

  const { payload } = await buildPayloadFromFiles([file], { label: 'Spotify export' });
  assert.equal(payload.listens.length, 1);
  assert.equal(payload.listens[0][3], 'Two');
  assert.equal(payload.from, '2023-02-01T00:00:00.000Z');
});

test('reports a ZIP without a streaming history instead of failing silently', async () => {
  const file = spotifyFile({ 'Spotify Account Data/Playlist1.json': strToU8('{}') });

  await assert.rejects(buildPayloadFromFiles([file]), /No streaming history/);
});

test('accepts an already extracted JSON history file', async () => {
  const file = {
    name: 'StreamingHistory0.json',
    text: async () =>
      JSON.stringify([{ endTime: '2020-01-01 12:00', artistName: 'A', trackName: 'T', msPlayed: 180_000 }]),
  };

  const { payload } = await buildPayloadFromFiles([file]);
  assert.equal(payload.listens.length, 1);
  // The legacy shape has no album and no zone; it is parsed as local time.
  assert.equal(payload.listens[0][2], null);
});

test('the uploaded payload passes the server-side validation', () => {
  const { payload } = buildPayloadFromStreams([
    extended('2024-05-01T10:00:00Z', 'One', 'Artist'),
    extended('2024-05-02T10:00:00Z', 'Two', 'Artist'),
  ]);

  const result = readImportPayload(JSON.parse(JSON.stringify(payload)));
  assert.equal(result.ok, true);
  assert.equal(result.body.count, 2);
  assert.equal(SPOTIFY_MAX_LISTENS >= result.body.count, true);
});
