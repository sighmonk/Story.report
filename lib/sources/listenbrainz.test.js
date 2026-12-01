import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  collectListens,
  createListenbrainzSource,
  musicbrainzSearchQueries,
  normalizeListenbrainzListen,
  pickMusicbrainzArtist,
  tagNamesFromMusicbrainz,
} from './listenbrainz.js';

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

// --- tag resolution -------------------------------------------------------

function stubHttp(routes) {
  const calls = [];
  const http = async (url, options = {}) => {
    calls.push({ url, params: options.params || {} });
    const result = routes(url, options || {});
    if (result === undefined) throw Object.assign(new Error(`unexpected ${url}`), { status: 404 });
    if (typeof result === 'number') throw Object.assign(new Error(`HTTP ${result}`), { status: result });
    return { status: 200, data: result, headers: {} };
  };
  return { http, calls };
}

function tempCacheDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-tags-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createSource(t, http) {
  return createListenbrainzSource({
    username: 'listener',
    cacheDir: tempCacheDir(t),
    http,
    musicbrainzMinIntervalMs: 0,
  });
}

test('flattens MusicBrainz genres and tags into unique names', () => {
  assert.deepEqual(
    tagNamesFromMusicbrainz({ genres: [{ name: 'electronic' }], tags: [{ name: 'ambient' }, { name: 'electronic' }] }),
    ['electronic', 'ambient']
  );
});

test('builds a fallback search query for feat. credits', () => {
  assert.deepEqual(musicbrainzSearchQueries('Röyksopp feat. Susanne Sundfør'), [
    'Röyksopp feat. Susanne Sundfør',
    'Röyksopp',
  ]);
  assert.deepEqual(musicbrainzSearchQueries('  Röyksopp  '), ['Röyksopp']);
});

test('ignores low-confidence MusicBrainz search hits', () => {
  const artists = [
    { id: 'low', name: 'Someone Else', score: 60 },
    { id: 'ok', name: 'Röyksopp', score: 100 },
  ];

  assert.equal(pickMusicbrainzArtist(artists, 'Röyksopp').id, 'ok');
  assert.equal(pickMusicbrainzArtist([{ id: 'low', name: 'X', score: 40 }], 'X'), null);
});

test('reads tags by MBID and caches them', async (t) => {
  const { http, calls } = stubHttp((url) => {
    if (url.endsWith(`/artist/${ROYKSOPP}`)) {
      return { genres: [{ name: 'electronic' }], tags: [{ name: 'ambient' }] };
    }
    return undefined;
  });
  const source = createSource(t, http);
  const artists = [{ name: 'Röyksopp', artistMbids: [ROYKSOPP], playcount: 5 }];

  assert.deepEqual((await source.getTopTags(artists)).map((tag) => tag.name), ['electronic', 'ambient']);
  assert.deepEqual((await source.getTopTags(artists)).map((tag) => tag.name), ['electronic', 'ambient']);
  assert.equal(calls.length, 1);
});

test('resolves an artist MBID by name when the listens carry none', async (t) => {
  const { http, calls } = stubHttp((url, options) => {
    if (url.endsWith('/artist') && options.params.query === 'artist:"Local Band"') {
      return { artists: [{ id: 'resolved-mbid', name: 'Local Band', score: 100, tags: [{ name: 'indie' }] }] };
    }
    return undefined;
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([{ name: 'Local Band', artistMbids: [], playcount: 3 }]);

  assert.deepEqual(tags, [{ name: 'indie', count: 3 }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.query, 'artist:"Local Band"');
});

test('retries with the lead artist when a feat. credit finds nothing', async (t) => {
  const { http, calls } = stubHttp((url, options) => {
    if (options.params.query === 'artist:"A feat. B"') return { artists: [] };
    if (options.params.query === 'artist:"A"') {
      return { artists: [{ id: 'a-mbid', name: 'A', score: 100, tags: [{ name: 'pop' }] }] };
    }
    return undefined;
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([{ name: 'A feat. B', playcount: 1 }]);

  assert.deepEqual(tags, [{ name: 'pop', count: 1 }]);
  assert.deepEqual(calls.map((call) => call.params.query), ['artist:"A feat. B"', 'artist:"A"']);
});

test('falls back to Deezer genres when MusicBrainz is unavailable', async (t) => {
  const { http, calls } = stubHttp((url) => {
    if (url.startsWith('https://musicbrainz.org')) return 503;
    if (url.endsWith('/search/artist')) return { data: [{ id: 480 }] };
    if (url.endsWith('/artist/480/albums')) return { data: [{ genre_id: 106 }] };
    if (url.endsWith('/genre')) return { data: [{ id: 106, name: 'Electro' }] };
    return undefined;
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([
    { name: 'Artist One', playcount: 4 },
    { name: 'Artist Two', playcount: 2 },
    { name: 'Artist Three', playcount: 1 },
  ]);

  assert.deepEqual(tags, [{ name: 'Electro', count: 7 }]);
  // The 5xx response puts MusicBrainz on cooldown after the first attempt.
  assert.equal(calls.filter((call) => call.url.startsWith('https://musicbrainz.org')).length, 1);
});

test('returns no tags when neither provider has an answer', async (t) => {
  const { http } = stubHttp((url) => {
    if (url.startsWith('https://musicbrainz.org')) return 503;
    if (url.endsWith('/search/artist')) return { data: [] };
    return undefined;
  });
  const source = createSource(t, http);

  assert.deepEqual(await source.getTopTags([{ name: 'Nobody', playcount: 1 }]), []);
});
