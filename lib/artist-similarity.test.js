import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_EDGE_THRESHOLD,
  analyseArtists,
  buildArtistMap,
  buildArtistVectors,
  buildCoherence,
  buildSimilarityMatrix,
  cosineSimilarity,
  jaccardSimilarity,
  layoutArtists,
} from './artist-similarity.js';

function tags(...entries) {
  return new Map(entries);
}

const AMBIENT = {
  name: 'Alpha',
  playcount: 40,
  tags: tags(['ambient', 100], ['electronic', 60]),
};
const DRONE = {
  name: 'Beta',
  playcount: 30,
  tags: tags(['ambient', 90], ['drone', 50]),
};
const TECHNO = {
  name: 'Gamma',
  playcount: 20,
  tags: tags(['techno', 100], ['electronic', 70]),
};
const POLKA = {
  name: 'Delta',
  playcount: 10,
  tags: tags(['polka', 100]),
};

function artistTagsFrom(entries) {
  return entries.map((entry) => ({
    name: entry.name,
    tags: [...entry.tags.entries()].map(([name, weight]) => ({ name, weight })),
  }));
}

function artistsFrom(entries) {
  return entries.map((entry) => ({ name: entry.name, playcount: entry.playcount }));
}

test('cosineSimilarity is scale-invariant and bounded', () => {
  const left = tags(['ambient', 2], ['drone', 1]);
  const right = tags(['ambient', 200], ['drone', 100]);
  assert.equal(Math.round(cosineSimilarity(left, right) * 1000), 1000);
  assert.equal(cosineSimilarity(left, tags(['polka', 5])), 0);
  assert.equal(cosineSimilarity(new Map(), right), 0);
});

test('jaccardSimilarity compares the genre sets', () => {
  assert.equal(jaccardSimilarity(['ambient', 'drone'], ['ambient', 'drone']), 1);
  assert.equal(jaccardSimilarity(['ambient'], ['polka']), 0);
  assert.equal(jaccardSimilarity(['ambient', 'drone'], ['ambient']), 1 / 2);
});

test('buildArtistVectors keeps only artists with usable genre tags', () => {
  const entries = buildArtistVectors({
    artists: artistsFrom([AMBIENT, DRONE, POLKA]),
    artistTags: [
      ...artistTagsFrom([AMBIENT, DRONE]),
      { name: 'Polka', tags: [{ name: '1990s', weight: 40 }, { name: '  ', weight: 5 }] },
    ],
  });

  assert.deepEqual(
    entries.map((entry) => entry.name),
    ['Alpha', 'Beta']
  );
  // The share of the selected plays scales the vector; cosine ignores it.
  assert.equal(Math.round(entries[0].share * 100) / 100, 0.5);
  assert.ok(entries[0].vector.get('ambient') > entries[0].vector.get('electronic'));
});

test('buildArtistMap is deterministic for the same input', () => {
  const input = {
    artists: artistsFrom([AMBIENT, DRONE, TECHNO, POLKA]),
    artistTags: artistTagsFrom([AMBIENT, DRONE, TECHNO, POLKA]),
  };

  const first = buildArtistMap(input);
  const second = buildArtistMap(input);

  assert.deepEqual(first, second);
  assert.equal(first.nodes.length, 4);
  assert.ok(first.edges.every((edge) => edge.score >= DEFAULT_EDGE_THRESHOLD));
});

test('an artist without a shared genre stays isolated', () => {
  const map = buildArtistMap({
    artists: artistsFrom([AMBIENT, DRONE, TECHNO, POLKA]),
    artistTags: artistTagsFrom([AMBIENT, DRONE, TECHNO, POLKA]),
  });

  const polka = map.nodes.find((node) => node.name === 'Delta');
  assert.ok(!map.edges.some((edge) => edge.a === polka.key || edge.b === polka.key));
  assert.equal(map.clusters.find((cluster) => cluster.index === polka.cluster).size, 1);
});

test('the layout falls back to a circle when there is nothing to project', () => {
  const circle = layoutArtists([
    [1, 0],
    [0, 1],
  ]);
  assert.equal(circle.length, 2);
  for (const point of circle) {
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
    assert.equal(Math.round(Math.hypot(point.x, point.y) * 100) / 100, 1);
  }

  const identical = [
    ['ambient', 1],
    ['ambient', 1],
    ['ambient', 1],
  ].map(([, weight], index) => ({
    key: `artist-${index}`,
    name: `Artist ${index}`,
    playcount: 1,
    share: 0.33,
    tags: ['ambient'],
    vector: tags(['ambient', weight]),
  }));
  const { cosine } = buildSimilarityMatrix(identical);
  const points = layoutArtists(cosine);
  assert.equal(points.length, 3);
  assert.ok(points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('hasEnough needs five artists with genre data', () => {
  const four = [AMBIENT, DRONE, TECHNO, POLKA];
  assert.equal(
    buildArtistMap({ artists: artistsFrom(four), artistTags: artistTagsFrom(four) }).hasEnough,
    false
  );

  const five = [...four, { name: 'Echo', playcount: 5, tags: tags(['ambient', 40]) }];
  assert.equal(
    buildArtistMap({ artists: artistsFrom(five), artistTags: artistTagsFrom(five) }).hasEnough,
    true
  );
});

function listens(sequence) {
  return sequence.map((artist, index) => ({ artist, listenedAt: 1_700_000_000_000 + index * 60_000 }));
}

test('coherence ignores same-artist pairs and artists outside the map', () => {
  const entries = buildArtistVectors({
    artists: artistsFrom([AMBIENT, DRONE]),
    artistTags: artistTagsFrom([AMBIENT, DRONE]),
  });
  const map = buildArtistMap({
    artists: artistsFrom([AMBIENT, DRONE]),
    artistTags: artistTagsFrom([AMBIENT, DRONE]),
  });

  const result = buildCoherence({
    listens: listens(['Alpha', 'Alpha', 'Beta', 'Someone Else', 'Alpha']),
    entries,
    map,
  });

  // Alpha -> Beta, Beta -> Someone Else and Someone Else -> Alpha are changes;
  // only the first has both ends in the map.
  assert.equal(result.transitions, 3);
  assert.equal(result.knownTransitions, 1);
  assert.ok(result.transitionSimilarity > 0.7);
  assert.equal(result.sameClusterShare, 1);
  assert.equal(result.label, 'Cohesive');
});

test('an alternating disjoint rotation reads as genre-hopping', () => {
  const four = [AMBIENT, DRONE, TECHNO, POLKA];
  const result = analyseArtists({
    artists: artistsFrom(four),
    artistTags: artistTagsFrom(four),
    listens: listens(['Alpha', 'Gamma', 'Alpha', 'Gamma', 'Alpha', 'Gamma']),
  });

  assert.equal(result.map.hasEnough, false);
  assert.ok(result.coherence.transitionSimilarity > 0 && result.coherence.transitionSimilarity < 0.5);
  assert.equal(result.coherence.label, 'Genre-hopping');
  assert.ok(result.coherence.dominantGenreShare > 0);
  assert.ok(result.coherence.entropy > 0);
});
