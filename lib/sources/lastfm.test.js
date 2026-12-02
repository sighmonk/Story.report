import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeRecentTrack, lastfmErrorMessage, PRO_REQUIRED_HINT } from './lastfm.js';

const ROYKSOPP = '1c70a3fc-fa3c-4be1-8b55-c3192db8a884';

function recentTrack(overrides = {}) {
  return {
    artist: { mbid: ROYKSOPP, '#text': 'Röyksopp' },
    album: { mbid: '', '#text': 'Profound Mysteries II' },
    name: 'Some Resolve',
    mbid: 'recording-mbid',
    duration: '402',
    date: { uts: '1700000000' },
    image: [
      { size: 'small', '#text': 'https://example.test/small.jpg' },
      { size: 'extralarge', '#text': 'https://example.test/large.jpg' },
    ],
    ...overrides,
  };
}

test('maps a Last.fm track onto the normalised listen', () => {
  const listen = normalizeRecentTrack(recentTrack());

  assert.equal(listen.listenedAt, 1_700_000_000_000);
  assert.equal(listen.artist, 'Röyksopp');
  assert.equal(listen.artistKey, ROYKSOPP);
  assert.deepEqual(listen.artistMbids, [ROYKSOPP]);
  assert.equal(listen.album, 'Profound Mysteries II');
  assert.equal(listen.track, 'Some Resolve');
  assert.equal(listen.trackMbid, 'recording-mbid');
  assert.equal(listen.durationMs, 402);
  assert.equal(listen.artworkUrl, 'https://example.test/large.jpg');
});

test('ignores the now-playing entry that has no timestamp', () => {
  assert.equal(normalizeRecentTrack(recentTrack({ date: undefined })), null);
});

test('ignores entries without an artist or a track name', () => {
  assert.equal(normalizeRecentTrack(recentTrack({ name: '' })), null);
  assert.equal(normalizeRecentTrack(recentTrack({ artist: { '#text': '' } })), null);
});

test('falls back to the artist name when Last.fm has no MBID', () => {
  const listen = normalizeRecentTrack(recentTrack({ artist: { '#text': 'Local Band' } }));

  assert.deepEqual(listen.artistMbids, []);
  assert.equal(listen.artistKey, 'Local Band');
});

test('keeps a listen without album metadata', () => {
  const listen = normalizeRecentTrack(recentTrack({ album: undefined }));

  assert.equal(listen.album, null);
  assert.equal(listen.albumKey, null);
});

test('explains the Pro requirement when Last.fm blocks a read', () => {
  const message = lastfmErrorMessage(
    33,
    'Pro Required - The owner of this API key must have an active Pro subscription to call this method'
  );

  assert.match(message, /Pro Required/);
  assert.match(message, /ListenBrainz/);
  assert.equal(lastfmErrorMessage(33, undefined).includes(PRO_REQUIRED_HINT), true);
});
