import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  canonicalGenreName,
  collectListens,
  createListenbrainzSource,
  genreNamesFromTags,
  isGenreTag,
  isNoiseTag,
  musicbrainzSearchQueries,
  normalizeListenbrainzListen,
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

  assert.equal(listen.listenedAt, 1_700_000_000_000);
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
  // The listen at exactly `to` is included, the one before `from` is not, and
  // the model stores epoch milliseconds even though the provider sent seconds.
  assert.deepEqual(
    listens.map((listen) => listen.listenedAt),
    [2_000_000, 1_500_000, 1_200_000]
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

// --- genre resolution -----------------------------------------------------

function stubHttp(routes) {
  const calls = [];
  const http = async (url, options = {}) => {
    calls.push({ url, params: options.params || {} });
    // Normalise params so route handlers can read `options.params.query` even
    // for requests that send none.
    const result = routes(url, { ...options, params: options.params || {} });
    if (result === undefined) throw Object.assign(new Error(`unexpected ${url}`), { status: 404 });
    if (typeof result === 'number') throw Object.assign(new Error(`HTTP ${result}`), { status: result });
    // A route may answer with a full response ({ status, data }) to model 204s.
    if (result && typeof result === 'object' && typeof result.status === 'number' && 'data' in result) {
      return { headers: {}, ...result };
    }
    return { status: 200, data: result, headers: {} };
  };
  return { http, calls };
}

function stubPost(rows) {
  const calls = [];
  const postJson = async (url, options = {}) => {
    calls.push({ url, body: options.data });
    return { status: 200, data: rows, headers: {} };
  };
  return { postJson, calls };
}

// Answers a batched `artist:"A" OR artist:"B"` query with fake hits.
function musicbrainzSearch(tagsByName) {
  return (url, options) => {
    if (!url.endsWith('/artist')) return undefined;
    const names = [...String(options.params.query || '').matchAll(/artist:"([^"]+)"/g)].map(
      (match) => match[1]
    );
    return {
      artists: names
        .filter((name) => Object.prototype.hasOwnProperty.call(tagsByName, name))
        .map((name) => ({
          id: `mbid-${name}`,
          name,
          score: 100,
          // The last tag has the fewest votes, so a test can tell weight from order.
          tags: tagsByName[name].map((tag, index, all) => ({
            name: tag,
            count: all.length - index,
          })),
        })),
    };
  };
}

function tempCacheDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-report-tags-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createSource(t, http, postJson) {
  return createListenbrainzSource({
    username: 'listener',
    cacheDir: tempCacheDir(t),
    http,
    postJson,
    musicbrainzMinIntervalMs: 0,
  });
}

const itunesHit = (artistName, primaryGenreName) => ({ results: [{ artistName, primaryGenreName }] });

test('keeps only tags that name a real genre, strongest first', () => {
  assert.deepEqual(
    genreNamesFromTags([
      { name: 'trip hop', count: 2 },
      { name: 'warp' },
      { name: 'japan' },
      { name: 'british' },
      { name: 'hip hop', count: 9 },
      { name: 'boom bap', count: 4 },
    ]),
    ['hip hop', 'boom bap', 'trip hop']
  );
});

test('recognises genres and rejects free-form tags', () => {
  for (const tag of ['boom bap', 'ambient techno', 'indietronica', 'jazz rap']) {
    assert.equal(isGenreTag(tag), true, tag);
  }
  for (const tag of ['warp', 'the lost generation', 'death by car crash', 'edit', 'japan']) {
    assert.equal(isGenreTag(tag), false, tag);
  }
});

test('canonicalises genres so providers merge into one word', () => {
  assert.equal(canonicalGenreName('Hip-Hop/Rap'), 'hip hop');
  assert.equal(canonicalGenreName('R&B/Soul'), 'r and b');
  assert.equal(canonicalGenreName('Electronica'), 'electronic');
  assert.equal(canonicalGenreName('Acid Jazz'), 'acid jazz');
});

test('drops country, collection and decade tags', () => {
  for (const tag of ['british', 'UK', 'scottish', 'britannique', 'seen live', 'favorites', '80s']) {
    assert.equal(isNoiseTag(tag), true, tag);
  }
  for (const tag of ['polish hip hop', 'acid jazz', 'uk garage', 'britpop']) {
    assert.equal(isNoiseTag(tag), false, tag);
  }
});

test('builds a fallback search query for feat. credits', () => {
  assert.deepEqual(musicbrainzSearchQueries('Röyksopp feat. Susanne Sundfør'), [
    'Röyksopp feat. Susanne Sundfør',
    'Röyksopp',
  ]);
  assert.deepEqual(musicbrainzSearchQueries('  Röyksopp  '), ['Röyksopp']);
});

test('resolves several artists per MusicBrainz request and caches tags', async (t) => {
  const search = musicbrainzSearch({
    'Artist One': ['hip hop', 'boom bap'],
    'Artist Two': ['jazz rap'],
    'Artist Three': ['trip hop'],
    'Artist Four': ['ambient'],
    'Artist Five': ['techno'],
  });
  const { http, calls } = stubHttp((url, options) => {
    if (options.params.term) return { results: [] }; // iTunes
    return search(url, options);
  });
  const source = createSource(t, http);
  const artists = [
    { name: 'Artist One', playcount: 10 },
    { name: 'Artist Two', playcount: 6 },
    { name: 'Artist Three', playcount: 4 },
    { name: 'Artist Four', playcount: 3 },
    { name: 'Artist Five', playcount: 2 },
  ];

  const tags = await source.getTopTags(artists);

  assert.deepEqual(tags.slice(0, 3), [
    { name: 'hip hop', count: 7 },
    { name: 'jazz rap', count: 6 },
    { name: 'trip hop', count: 4 },
  ]);
  // Five artists fit in two batched searches.
  const searches = calls.filter((call) => call.url.endsWith('/artist') && call.params.query);
  assert.equal(searches.length, 2);
  assert.match(searches[0].params.query, /artist:"Artist One" OR artist:"Artist Two"/);

  const requestsAfterFirstRun = calls.length;
  await source.getTopTags(artists);
  assert.equal(calls.length, requestsAfterFirstRun);
});

test('weights genres by the MusicBrainz vote count', async (t) => {
  const { http } = stubHttp((url, options) => {
    if (options.params.term) return { results: [] };
    return {
      artists: [
        {
          id: 'jamiroquai',
          name: 'Jamiroquai',
          score: 100,
          tags: [
            { name: 'acid jazz', count: 11 },
            { name: 'funk', count: 6 },
            { name: 'disco', count: 1 },
          ],
        },
      ],
    };
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([{ name: 'Jamiroquai', playcount: 100 }]);

  assert.deepEqual(
    tags.map((tag) => tag.name),
    ['acid jazz', 'funk', 'disco']
  );
  // 100 plays split across the tags by vote share (11/18, 6/18, 1/18).
  assert.deepEqual(
    tags.map((tag) => tag.count),
    [61, 33, 6]
  );
});

test('keeps non-genre tags out of getTopTags but in the tag pool', async (t) => {
  const { http } = stubHttp((url, options) => {
    if (options.params.term) return { results: [] };
    return {
      artists: [
        {
          id: 'odd',
          name: 'Odd',
          score: 100,
          tags: [
            { name: 'hip hop', count: 9 },
            { name: 'ofwgkta', count: 7 },
          ],
        },
      ],
    };
  });
  const source = createSource(t, http);
  const artists = [{ name: 'Odd', playcount: 10 }];

  // 10 plays split 9/16 and 7/16 across the two tags.
  assert.deepEqual(await source.getTopTags(artists), [{ name: 'hip hop', count: 6 }]);
  assert.deepEqual(await source.getArtistTags(artists), [
    { name: 'Odd', tags: [{ name: 'hip hop', weight: 9 }] },
  ]);

  const pool = await source.getTagPool(artists);
  assert.deepEqual(pool.genres, [{ name: 'hip hop', count: 6 }]);
  assert.deepEqual(pool.tags, [{ name: 'ofwgkta', count: 4 }]);
});

test('retries a feat. credit with the lead artist name', async (t) => {
  const { http, calls } = stubHttp((url, options) => {
    if (options.params.term) return { results: [] };
    const query = String(options.params.query || '');
    if (query === 'artist:"A feat. B"') return { artists: [] };
    if (query === 'artist:"A"') {
      return { artists: [{ id: 'a', name: 'A', score: 100, tags: [{ name: 'pop' }] }] };
    }
    return undefined;
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([{ name: 'A feat. B', playcount: 3 }]);

  assert.deepEqual(tags, [{ name: 'pop', count: 3 }]);
  assert.deepEqual(
    calls.map((call) => call.params.query).filter(Boolean),
    ['artist:"A feat. B"', 'artist:"A"']
  );
});

test('adds an iTunes genre for an artist MusicBrainz does not know', async (t) => {
  const { http } = stubHttp((url, options) => {
    if (options.params.term) return itunesHit('Miły ATZ', 'Hip-Hop/Rap');
    if (options.params.query) return { artists: [] };
    return undefined;
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([{ name: 'Miły ATZ', playcount: 16 }]);

  assert.deepEqual(tags, [{ name: 'hip hop', count: 16 }]);
});

test('ignores an iTunes hit for a different artist', async (t) => {
  const { http } = stubHttp((url, options) => {
    if (options.params.query) return 503;
    if (options.params.term) return itunesHit('Somebody Else', 'Pop');
    return undefined;
  });
  const source = createSource(t, http);

  assert.deepEqual(await source.getTopTags([{ name: 'Obscure Act', playcount: 2 }]), []);
});

test('stops calling MusicBrainz after repeated failures', async (t) => {
  const { http, calls } = stubHttp((url, options) => {
    if (options.params.query) return 503;
    if (options.params.term) return { results: [] };
    return undefined;
  });
  const source = createSource(t, http);

  const artists = Array.from({ length: 20 }, (_, index) => ({
    name: `Artist ${index}`,
    playcount: 1,
  }));
  await source.getTopTags(artists);

  const musicbrainzCalls = calls.filter((call) => call.params.query).length;
  assert.ok(musicbrainzCalls <= 6, `expected at most 6 MusicBrainz calls, got ${musicbrainzCalls}`);
});

test('falls back to Deezer genres when MusicBrainz and iTunes have nothing', async (t) => {
  const { http } = stubHttp((url, options) => {
    if (options.params.query) return 503;
    if (options.params.term) return { results: [] };
    if (url.endsWith('/search/artist')) return { data: [{ id: 480 }] };
    if (url.endsWith('/artist/480/albums')) return { data: [{ genre_id: 106 }] };
    if (url.endsWith('/genre')) return { data: [{ id: 106, name: 'Electro' }] };
    return undefined;
  });
  const source = createSource(t, http);

  const tags = await source.getTopTags([
    { name: 'Artist One', playcount: 4 },
    { name: 'Artist Two', playcount: 2 },
  ]);

  assert.deepEqual(tags, [{ name: 'electro', count: 6 }]);
});

test('returns no tags when no provider has an answer', async (t) => {
  const { http } = stubHttp((url, options) => {
    if (options.params.query) return 503;
    if (options.params.term) return { results: [] };
    if (url.endsWith('/search/artist')) return { data: [] };
    return undefined;
  });
  const source = createSource(t, http);

  assert.deepEqual(await source.getTopTags([{ name: 'Nobody', playcount: 1 }]), []);
});

test('resolves release and recording tags by MBID and caches the answer', async (t) => {
  const { http, calls } = stubHttp((url) => {
    if (url.endsWith('/release/release-1')) {
      return { tags: [{ name: 'ambient', count: 5 }, { name: 'idm', count: 2 }] };
    }
    if (url.endsWith('/recording/recording-1')) {
      return { tags: [{ name: 'downtempo', count: 3 }] };
    }
    return undefined;
  });
  const source = createSource(t, http);

  const albums = await source.getAlbumTags([{ name: 'Album One', playcount: 6, mbid: 'release-1' }]);
  assert.deepEqual(albums, [
    {
      name: 'Album One',
      playcount: 6,
      tags: [
        { name: 'ambient', weight: 5 },
        { name: 'idm', weight: 2 },
      ],
    },
  ]);
  assert.equal(calls[0].url.endsWith('/release/release-1'), true);
  assert.equal(calls[0].params.inc, 'tags');

  const tracks = await source.getTrackTags([
    { name: 'Track One', playcount: 4, mbid: 'recording-1' },
  ]);
  assert.equal(tracks[0].tags[0].name, 'downtempo');

  const before = calls.length;
  await source.getAlbumTags([{ name: 'Album One', playcount: 6, mbid: 'release-1' }]);
  assert.equal(calls.length, before);
});

test('skips entities without an MBID and drops a failed lookup', async (t) => {
  const { http, calls } = stubHttp(() => 503);
  const source = createSource(t, http);

  assert.deepEqual(
    await source.getAlbumTags([
      { name: 'No id', playcount: 3 },
      { name: 'Broken', playcount: 2, mbid: 'release-x' },
    ]),
    []
  );
  assert.equal(calls.length, 1);
});

test('asks Labs once for up to five seed MBIDs and caches the answer', async (t) => {
  const { postJson, calls } = stubPost([
    { artist_mbid: 'nirvana', name: 'Nirvana', score: 9, reference_mbid: 'seed-0' },
  ]);
  const source = createSource(t, stubHttp(() => undefined).http, postJson);
  const seeds = Array.from({ length: 7 }, (_, index) => ({
    name: `Seed ${index}`,
    artistMbid: `seed-${index}`,
  }));

  const first = await source.getSimilarArtists({ seeds });
  const second = await source.getSimilarArtists({ seeds });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://labs.api.listenbrainz.org/similar-artists/json');
  assert.equal(calls[0].body[0].artist_mbids.length, 5);
  assert.equal(first[0].seed, 'Seed 0');
  assert.equal(first[0].artistMbid, 'nirvana');
  assert.deepEqual(second, first);
});

test('returns no similar artists without seed MBIDs or on a provider failure', async (t) => {
  const { postJson, calls } = stubPost([]);
  const source = createSource(t, stubHttp(() => undefined).http, postJson);

  assert.deepEqual(await source.getSimilarArtists({ seeds: [{ name: 'No id' }] }), []);
  assert.equal(calls.length, 0);
});

test('resolves Deezer albums and keeps only real studio albums', async (t) => {
  const { http, calls } = stubHttp((url) => {
    if (url.endsWith('/search/artist')) return { data: [{ id: 7, name: 'Radiohead' }] };
    if (url.endsWith('/artist/7/albums')) {
      return {
        data: [
          {
            id: 1,
            title: 'The Bends',
            record_type: 'album',
            release_date: '1995-03-13',
            cover_medium: 'https://img/bends.jpg',
          },
          { id: 2, title: 'The Bends (Live)', record_type: 'album' },
          { id: 3, title: 'Fake Plastic Trees', record_type: 'single' },
        ],
      };
    }
    return undefined;
  });
  const source = createSource(t, http);

  const albums = await source.getArtistAlbums({ name: 'Radiohead' });
  await source.getArtistAlbums({ name: 'Radiohead' });

  assert.deepEqual(albums.map((album) => album.name), ['The Bends']);
  assert.equal(albums[0].year, 1995);
  assert.equal(albums[0].imageUrl, 'https://img/bends.jpg');
  assert.equal(calls.filter((call) => call.url.endsWith('/albums')).length, 1);
});

test('treats a 204 recommendation answer as an empty, cached result', async (t) => {
  const { http, calls } = stubHttp((url) => {
    if (url.includes('/1/cf/recommendation/user/')) return { status: 204, data: '' };
    return undefined;
  });
  const source = createSource(t, http);

  assert.deepEqual(await source.getRecommendedTracks({ count: 5 }), []);
  assert.deepEqual(await source.getRecommendedTracks({ count: 5 }), []);
  assert.equal(calls.length, 1);
});

test('flattens radio recordings, strongest first', async (t) => {
  const { http } = stubHttp((url) => {
    if (!url.includes('/1/lb-radio/artist/')) return undefined;
    return {
      artistOne: [
        {
          recording_mbid: 'quiet',
          similar_artist_mbid: 'nirvana',
          similar_artist_name: 'Nirvana',
          total_listen_count: 4,
        },
      ],
      artistTwo: [
        {
          recording_mbid: 'loud',
          similar_artist_mbid: 'pixies',
          similar_artist_name: 'Pixies',
          total_listen_count: 40,
        },
      ],
    };
  });
  const source = createSource(t, http);

  const recordings = await source.getRadioRecordings({ seedMbid: 'seed' });

  assert.deepEqual(recordings.map((entry) => entry.recordingMbid), ['loud', 'quiet']);
  assert.equal(recordings[0].artist, 'Pixies');
});

test('resolves recording titles in one batched metadata call and caches them', async (t) => {
  const { http, calls } = stubHttp((url) => {
    if (!url.includes('/1/metadata/recording/')) return undefined;
    return {
      'rec-1': {
        recording: { name: 'Creep' },
        artist: { name: 'Radiohead', artists: [{ name: 'Radiohead' }] },
        release: { name: 'Pablo Honey', mbid: 'rel-1', caa_release_mbid: 'caa-1' },
      },
    };
  });
  const source = createSource(t, http);

  const metadata = await source.getRecordingMetadata({ mbids: ['rec-1', 'rec-2'] });
  await source.getRecordingMetadata({ mbids: ['rec-1'] });

  assert.equal(metadata.length, 1);
  assert.equal(metadata[0].name, 'Creep');
  assert.equal(metadata[0].artist, 'Radiohead');
  assert.equal(metadata[0].imageUrl, 'https://coverartarchive.org/release/caa-1/front-250');
  assert.equal(calls.length, 1);
});

test('forwards an abort signal to the listen pages', async (t) => {
  const seen = [];
  const source = createSource(t, async (url, options) => {
    seen.push(options);
    return { status: 200, data: { payload: { listens: [] } }, headers: {} };
  });
  const signal = new AbortController().signal;

  await source.getListens({ from: 0, to: 1_000, signal });

  assert.equal(seen.length, 1);
  assert.equal(seen[0].signal, signal);
});
