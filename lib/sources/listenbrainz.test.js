import test from 'node:test';
import assert from 'node:assert/strict';

import { collectListens, normalizeListenbrainzListen } from './listenbrainz.js';

const ROYKSOPP = '1c70a3fc-fa3c-4be1-8b55-c3192db8a884';
const SUNDFOR = 'f3f9e76a-0685-4a9a-97d1-6fa2b50f9fba';
const RELEASE = 'e96c2e7b-94fd-4fbe-9c44-1a27d8664825';

function rawListen(overrides = {}) {
  return {
    listened_at: 1_700_000_000,
    track_metadata: {
      artist_name: 'Röyksopp feat. Susanne Sundfør',
      release_name: 'Profound Mysteries II',
      track_name: 'Tell Him',
      additional_info: {
        artist_mbids: [ROYKSOPP, SUNDFOR],
        duration_ms: 326_560,
        recording_mbid: 'recording-mbid',
      },
      mbid_mapping: {
        artist_mbids: [ROYKSOPP, SUNDFOR],
        artists: [
          { artist_credit_name: 'Röyksopp', artist_mbid: ROYKSOPP, join_phrase: ' feat. ' },
          { artist_credit_name: 'Susanne Sundfør', artist_mbid: SUNDFOR, join_phrase: '' },
        ],
        caa_release_mbid: RELEASE,
        recording_mbid: 'recording-mbid',
        release_mbid: RELEASE,
      },
    },
    ...overrides,
  };
}

test('maps a ListenBrainz listen onto the normalised model', () => {
  const listen = normalizeListenbrainzListen(rawListen());

  assert.equal(listen.listenedAt, 1_700_000_000);
  assert.equal(listen.artist, 'Röyksopp feat. Susanne Sundfør');
  assert.equal(listen.artistKey, ROYKSOPP);
  assert.deepEqual(listen.artistMbids, [ROYKSOPP, SUNDFOR]);
  assert.equal(listen.album, 'Profound Mysteries II');
  assert.equal(listen.albumKey, RELEASE);
  assert.equal(listen.trackMbid, 'recording-mbid');
  assert.equal(listen.durationMs, 326_560);
  assert.equal(listen.artworkUrl, `https://coverartarchive.org/release/${RELEASE}/front-250`);
});

test('falls back to additional_info and display names without mbid_mapping', () => {
  const listen = normalizeListenbrainzListen({
    listened_at: 1_700_000_100,
    track_metadata: {
      artist_name: 'Local Band',
      release_name: 'Demo',
      track_name: 'Sketch',
      additional_info: { artist_mbids: [ROYKSOPP], release_mbid: RELEASE },
    },
  });

  assert.equal(listen.artistKey, ROYKSOPP);
  assert.equal(listen.albumMbid, RELEASE);
  assert.equal(listen.durationMs, null);
  assert.equal(listen.artworkUrl, `https://coverartarchive.org/release/${RELEASE}/front-250`);
});

test('keeps listens that carry no metadata mapping at all', () => {
  const listen = normalizeListenbrainzListen({
    listened_at: 1_700_000_200,
    track_metadata: { artist_name: 'Local Band', track_name: 'Sketch' },
  });

  assert.equal(listen.artistKey, 'Local Band');
  assert.deepEqual(listen.artistMbids, []);
  assert.equal(listen.album, null);
  assert.equal(listen.artworkUrl, null);
});

test('pages backwards with an exclusive max_ts until the window is covered', async () => {
  const from = 1_000;
  const to = 2_000;
  const pages = new Map([
    [2_001, [rawListen({ listened_at: 2_000 }), rawListen({ listened_at: 1_500 })]],
    [1_500, [rawListen({ listened_at: 1_200 }), rawListen({ listened_at: 900 })]],
  ]);
  const requested = [];

  const listens = await collectListens({
    from,
    to,
    pageSize: 2,
    fetchPage: async (maxTs) => {
      requested.push(maxTs);
      return pages.get(maxTs) || [];
    },
  });

  assert.deepEqual(requested, [2_001, 1_500]);
  // The listen at exactly `to` is included, the one before `from` is not.
  assert.deepEqual(
    listens.map((listen) => listen.listenedAt),
    [2_000, 1_500, 1_200]
  );
});

test('stops at the end of a short page instead of asking for more', async () => {
  let calls = 0;

  const listens = await collectListens({
    from: 0,
    to: 10_000,
    pageSize: 2,
    fetchPage: async () => {
      calls += 1;
      return [rawListen({ listened_at: 5_000 })];
    },
  });

  assert.equal(calls, 1);
  assert.equal(listens.length, 1);
});
