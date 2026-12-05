/**
 * Pure, deterministic artist-similarity model for `/stats`.
 *
 * The caller supplies the plays of the range, the per-artist genre tags the
 * adapters already resolved, and nothing else: no network, no clock, no
 * randomness. The same input always produces the same coordinates, clusters and
 * coherence numbers, which is what makes the map testable.
 */

import { canonicalGenreName, isNoiseTag } from './sources/genres.js';

export const DEFAULT_ARTIST_LIMIT = 20;
export const MIN_MAP_ARTISTS = 5;
export const DEFAULT_EDGE_THRESHOLD = 0.45;

const EIGEN_ITERATIONS = 80;
const EIGEN_EPSILON = 1e-9;
const COHESIVE_SIMILARITY = 0.5;
const COHESIVE_CLUSTER_SHARE = 0.6;
const HOPPING_SIMILARITY = 0.25;
const HOPPING_CLUSTER_SHARE = 0.3;
const TOP_GENRES = 3;

export const COHERENCE_LABELS = {
  cohesive: 'Cohesive',
  mixed: 'Mixed',
  hopping: 'Genre-hopping',
};

export function normalizeArtistKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * One entry per top artist that has at least one genre tag. Tag weight is
 * multiplied by the artist's share of the selected plays, as the issue asks;
 * cosine is scale-invariant, so the share shapes the spread numbers rather than
 * the edge scores.
 */
export function buildArtistVectors({ artists = [], artistTags = [], limit = DEFAULT_ARTIST_LIMIT } = {}) {
  const tagsByName = new Map();
  for (const entry of Array.isArray(artistTags) ? artistTags : []) {
    const key = normalizeArtistKey(entry?.name);
    if (!key) continue;
    const tags = new Map();
    for (const tag of Array.isArray(entry?.tags) ? entry.tags : []) {
      const name = canonicalGenreName(tag?.name);
      const weight = Number(tag?.weight);
      if (!name || isNoiseTag(name) || !Number.isFinite(weight) || weight <= 0) continue;
      tags.set(name, Math.max(tags.get(name) || 0, weight));
    }
    if (tags.size) tagsByName.set(key, tags);
  }

  const ranked = (Array.isArray(artists) ? artists : [])
    .map((artist) => ({
      name: String(artist?.name || '').trim(),
      playcount: Number(artist?.playcount) || 0,
    }))
    .filter((artist) => artist.name && artist.playcount > 0)
    .slice(0, Math.max(1, limit));

  const totalPlays = ranked.reduce((sum, artist) => sum + artist.playcount, 0);
  const entries = [];
  for (const artist of ranked) {
    const key = normalizeArtistKey(artist.name);
    const tags = tagsByName.get(key);
    if (!tags) continue;
    const share = totalPlays ? artist.playcount / totalPlays : 0;
    const vector = new Map();
    for (const [name, weight] of tags) vector.set(name, weight * Math.max(share, Number.EPSILON));
    entries.push({
      key,
      name: artist.name,
      playcount: artist.playcount,
      share,
      tags: [...tags.keys()].sort(),
      vector,
    });
  }

  return entries;
}

export function cosineSimilarity(left, right) {
  if (!left?.size || !right?.size) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (const [key, value] of left) {
    leftNorm += value * value;
    const other = right.get(key);
    if (other) dot += value * other;
  }
  for (const value of right.values()) rightNorm += value * value;
  if (leftNorm <= 0 || rightNorm <= 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function jaccardSimilarity(left, right) {
  const a = left instanceof Set ? left : new Set(left || []);
  const b = right instanceof Set ? right : new Set(right || []);
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const value of a) if (b.has(value)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export function buildSimilarityMatrix(entries = []) {
  const size = entries.length;
  const cosine = Array.from({ length: size }, () => new Array(size).fill(0));
  const jaccard = Array.from({ length: size }, () => new Array(size).fill(0));
  for (let i = 0; i < size; i += 1) {
    cosine[i][i] = 1;
    jaccard[i][i] = 1;
    for (let j = i + 1; j < size; j += 1) {
      cosine[i][j] = cosine[j][i] = cosineSimilarity(entries[i].vector, entries[j].vector);
      jaccard[i][j] = jaccard[j][i] = jaccardSimilarity(entries[i].tags, entries[j].tags);
    }
  }
  return { cosine, jaccard };
}

// A fixed-seed LCG keeps power iteration reproducible without Math.random.
function deterministicStart(size, seed) {
  const values = new Array(size);
  let state = seed >>> 0 || 1;
  for (let index = 0; index < size; index += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    values[index] = (state / 4294967296) * 2 - 1;
  }
  return values;
}

// The eigenvector of a symmetric matrix is only defined up to its sign; fixing
// it by the dominant component makes the layout stable across runs.
function stabiliseVector(vector) {
  const sum = vector.reduce((total, value) => total + value, 0);
  let flip = sum < 0;
  if (Math.abs(sum) < EIGEN_EPSILON) {
    const anchor = vector.find((value) => Math.abs(value) > EIGEN_EPSILON) || 0;
    flip = anchor < 0;
  }
  return flip ? vector.map((value) => -value) : vector;
}

function powerIteration(matrix, seed) {
  const size = matrix.length;
  if (!size) return { vector: [], value: 0 };
  let vector = deterministicStart(size, seed);
  const startNorm = Math.hypot(...vector) || 1;
  vector = vector.map((value) => value / startNorm);
  let value = 0;
  for (let step = 0; step < EIGEN_ITERATIONS; step += 1) {
    const next = matrix.map((row) =>
      row.reduce((sum, cell, index) => sum + cell * vector[index], 0)
    );
    const norm = Math.hypot(...next);
    if (norm < EIGEN_EPSILON) return { vector: new Array(size).fill(0), value: 0 };
    vector = next.map((cell) => cell / norm);
    value = norm;
  }
  return { vector: stabiliseVector(vector), value };
}

function doubleCentre(distances) {
  const size = distances.length;
  const squared = distances.map((row) => row.map((value) => value * value));
  const rowMeans = squared.map((row) => row.reduce((sum, value) => sum + value, 0) / size);
  const grandMean = rowMeans.reduce((sum, value) => sum + value, 0) / size;
  return squared.map((row, i) =>
    row.map((value, j) => -0.5 * (value - rowMeans[i] - rowMeans[j] + grandMean))
  );
}

function circularLayout(size) {
  return Array.from({ length: size }, (_, index) => {
    const angle = (2 * Math.PI * index) / Math.max(1, size) - Math.PI / 2;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

function normalisePoints(points) {
  const max = points.reduce(
    (best, point) => Math.max(best, Math.abs(point.x), Math.abs(point.y)),
    0
  );
  if (max < EIGEN_EPSILON) return circularLayout(points.length);
  const scaled = points.map((point) => ({ x: point.x / max, y: point.y / max }));
  // Orient the drawing so the widest point sits on the positive side; MDS has
  // no preferred direction and a flip would move labels from render to render.
  const widest = scaled.reduce((best, point) => (Math.abs(point.x) > Math.abs(best.x) ? point : best), scaled[0]);
  if (widest.x < 0) for (const point of scaled) point.x = -point.x;
  const tallest = scaled.reduce((best, point) => (Math.abs(point.y) > Math.abs(best.y) ? point : best), scaled[0]);
  if (tallest.y < 0) for (const point of scaled) point.y = -point.y;
  return scaled;
}

/**
 * Classical MDS: double-centre the squared distances, take the top two
 * eigenvectors and use their square-rooted eigenvalues as the axes. Falls back
 * to a circle when the matrix carries no structure to project.
 */
export function layoutArtists(cosineMatrix = []) {
  const size = cosineMatrix.length;
  if (size === 0) return [];
  if (size < 3) return circularLayout(size);

  const centred = doubleCentre(cosineMatrix.map((row) => row.map((value) => 1 - value)));
  const first = powerIteration(centred, 1);
  if (first.value < EIGEN_EPSILON) return circularLayout(size);
  const deflated = centred.map((row, i) =>
    row.map((cell, j) => cell - first.value * first.vector[i] * first.vector[j])
  );
  const second = powerIteration(deflated, 2);
  const firstScale = Math.sqrt(Math.max(first.value, 0));
  const secondScale = second.value < EIGEN_EPSILON ? 0 : Math.sqrt(second.value);

  return normalisePoints(
    first.vector.map((value, index) => ({
      x: value * firstScale,
      y: second.vector[index] * secondScale,
    }))
  );
}

export function thresholdEdges(
  cosineMatrix = [],
  entries = [],
  threshold = DEFAULT_EDGE_THRESHOLD,
  jaccardMatrix = null
) {
  const edges = [];
  const size = cosineMatrix.length;
  for (let i = 0; i < size; i += 1) {
    for (let j = i + 1; j < size; j += 1) {
      const score = cosineMatrix[i][j];
      if (!(score >= threshold)) continue;
      edges.push({
        a: entries[i].key,
        b: entries[j].key,
        score,
        jaccard: jaccardMatrix ? jaccardMatrix[i][j] : 0,
      });
    }
  }
  return sortEdges(edges);
}

function sortEdges(edges) {
  return edges.sort(
    (left, right) =>
      right.score - left.score ||
      left.a.localeCompare(right.a, 'en') ||
      left.b.localeCompare(right.b, 'en')
  );
}

/**
 * One edge for every artist the fixed threshold leaves without a neighbour.
 *
 * A sparse artist (few tags, or unusual ones) can score under the threshold
 * against everybody and end up as a one-artist "cluster" that is labelled with
 * its own name. Such an artist is connected to the most similar artist it shares
 * at least one genre with, so it joins its closest scene; an artist that shares
 * no genre with anyone gets no edge and stays a genuine island. The extra edge
 * carries its real cosine score, which can be below the threshold.
 */
export function attachGenreSingletons(
  cosineMatrix = [],
  jaccardMatrix = [],
  entries = [],
  threshold = DEFAULT_EDGE_THRESHOLD
) {
  const size = cosineMatrix.length;
  const linked = new Set();
  for (let i = 0; i < size; i += 1) {
    for (let j = i + 1; j < size; j += 1) {
      if (cosineMatrix[i][j] >= threshold) {
        linked.add(i);
        linked.add(j);
      }
    }
  }

  const extra = [];
  for (let i = 0; i < size; i += 1) {
    if (linked.has(i)) continue;
    let best = null;
    for (let j = 0; j < size; j += 1) {
      if (i === j || !(jaccardMatrix[i]?.[j] > 0)) continue;
      const score = cosineMatrix[i][j];
      if (
        best === null ||
        score > best.score ||
        (score === best.score && entries[j].key < entries[best.index].key)
      ) {
        best = { index: j, score };
      }
    }
    if (!best) continue;

    extra.push({
      a: entries[i].key,
      b: entries[best.index].key,
      score: best.score,
      jaccard: jaccardMatrix[i][best.index],
      attached: true,
    });
    // The pair is connected now; a second pass would only duplicate the edge.
    linked.add(i);
    linked.add(best.index);
  }
  return extra;
}

function connectedComponents(size, edges, entries) {
  const parent = Array.from({ length: size }, (_, index) => index);
  const find = (index) => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    let cursor = index;
    while (parent[cursor] !== cursor) {
      const next = parent[cursor];
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };
  const indexByKey = new Map(entries.map((entry, index) => [entry.key, index]));
  for (const edge of edges) {
    const a = indexByKey.get(edge.a);
    const b = indexByKey.get(edge.b);
    if (a === undefined || b === undefined || a === b) continue;
    const left = find(a);
    const right = find(b);
    if (left !== right) parent[Math.max(left, right)] = Math.min(left, right);
  }
  const groups = new Map();
  for (let index = 0; index < size; index += 1) {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(index);
  }
  return [...groups.values()].sort((left, right) => right.length - left.length || left[0] - right[0]);
}

function clusterLabel(members, entries) {
  // A remaining lone artist shares no genre with anybody, so the label says so
  // instead of reading like a scene the artist belongs to.
  if (members.length === 1) return `${entries[members[0]].name} · no shared genre`;

  const weights = new Map();
  for (const index of members) {
    for (const tag of entries[index].tags) {
      const weight = entries[index].vector.get(tag) || 0;
      weights.set(tag, (weights.get(tag) || 0) + weight);
    }
  }
  const ranked = [...weights.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'en'))
    .slice(0, 2)
    .map(([name]) => name);
  return ranked.length ? ranked.join(' · ') : 'No shared genre';
}

function topGenres(entry, limit = TOP_GENRES) {
  return entry.tags
    .slice()
    .sort(
      (left, right) =>
        (entry.vector.get(right) || 0) - (entry.vector.get(left) || 0) ||
        left.localeCompare(right, 'en')
    )
    .slice(0, limit);
}

/**
 * JSON-safe map for the page and the stats cache: nodes carry their coordinates
 * and cluster, edges carry the score. Vectors stay out of the result.
 */
export function buildArtistMap({
  artists = [],
  artistTags = [],
  limit = DEFAULT_ARTIST_LIMIT,
  threshold = DEFAULT_EDGE_THRESHOLD,
} = {}) {
  return createMap(buildArtistVectors({ artists, artistTags, limit }), threshold);
}

function createMap(entries, threshold) {
  if (!entries.length) {
    return { nodes: [], edges: [], clusters: [], hasEnough: false, threshold };
  }

  const { cosine, jaccard } = buildSimilarityMatrix(entries);
  const edges = sortEdges([
    ...thresholdEdges(cosine, entries, threshold, jaccard),
    ...attachGenreSingletons(cosine, jaccard, entries, threshold),
  ]);
  const groups = connectedComponents(entries.length, edges, entries);
  const positions = layoutArtists(cosine);

  const clusterByIndex = new Map();
  const clusters = groups.map((members, position) => {
    const label = clusterLabel(members, entries);
    for (const index of members) clusterByIndex.set(index, position);
    return {
      index: position,
      label,
      size: members.length,
      share: members.reduce((sum, index) => sum + entries[index].share, 0),
      members: members.map((index) => entries[index].name),
    };
  });

  const nodes = entries.map((entry, index) => ({
    key: entry.key,
    name: entry.name,
    playcount: entry.playcount,
    share: entry.share,
    genres: topGenres(entry),
    cluster: clusterByIndex.get(index) ?? 0,
    x: positions[index]?.x ?? 0,
    y: positions[index]?.y ?? 0,
  }));

  return {
    nodes,
    edges,
    clusters,
    hasEnough: nodes.length >= MIN_MAP_ARTISTS,
    threshold,
  };
}

function toMillis(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function orderedListens(listens) {
  return (Array.isArray(listens) ? listens : [])
    .map((listen) => ({ listen, at: toMillis(listen?.listenedAt) }))
    .filter((entry) => entry.at !== null)
    .sort((left, right) => left.at - right.at)
    .map((entry) => entry.listen);
}

function genreDistribution(entries) {
  const weights = new Map();
  let total = 0;
  for (const entry of entries) {
    for (const tag of entry.tags) {
      const weight = (entry.vector.get(tag) || 0) * entry.share;
      if (weight <= 0) continue;
      weights.set(tag, (weights.get(tag) || 0) + weight);
      total += weight;
    }
  }
  if (!total) return { genres: [], dominantGenreShare: 0, entropy: 0 };
  const genres = [...weights.entries()]
    .map(([name, weight]) => ({ name, share: weight / total }))
    .sort((left, right) => right.share - left.share || left.name.localeCompare(right.name, 'en'));
  const entropy = -genres.reduce(
    (sum, genre) => sum + (genre.share > 0 ? genre.share * Math.log2(genre.share) : 0),
    0
  );
  return { genres, dominantGenreShare: genres[0]?.share || 0, entropy };
}

/**
 * Listening coherence from the ordered listens of the range.
 *
 * Only transitions between neighbouring listens of *different* artists count,
 * and only when both artists are in the map; nothing is invented for a period
 * the listener did not play through. The label thresholds are deliberately
 * documented here rather than tuned per view:
 * - Cohesive: mean similarity >= 0.5 and at least 60% of transitions stay in a
 *   cluster;
 * - Genre-hopping: mean similarity < 0.25 or under 30% of transitions stay in a
 *   cluster;
 * - Mixed: everything in between.
 */
export function buildCoherence({ listens = [], entries = [], map = null } = {}) {
  const vectorByKey = new Map(entries.map((entry) => [entry.key, entry.vector]));
  const clusterByKey = new Map((map?.nodes || []).map((node) => [node.key, node.cluster]));

  let transitions = 0;
  let knownTransitions = 0;
  let similaritySum = 0;
  let sameCluster = 0;
  let previousKey = null;

  for (const listen of orderedListens(listens)) {
    const key = normalizeArtistKey(listen?.artist);
    if (!key) continue;
    if (previousKey && key !== previousKey) {
      transitions += 1;
      const left = vectorByKey.get(previousKey);
      const right = vectorByKey.get(key);
      if (left && right) {
        knownTransitions += 1;
        similaritySum += cosineSimilarity(left, right);
        if (clusterByKey.get(previousKey) === clusterByKey.get(key)) sameCluster += 1;
      }
    }
    previousKey = key;
  }

  const spread = genreDistribution(entries);
  const transitionSimilarity = knownTransitions ? similaritySum / knownTransitions : null;
  const sameClusterShare = knownTransitions ? sameCluster / knownTransitions : null;

  let label = null;
  if (transitionSimilarity !== null && sameClusterShare !== null) {
    if (transitionSimilarity >= COHESIVE_SIMILARITY && sameClusterShare >= COHESIVE_CLUSTER_SHARE) {
      label = COHERENCE_LABELS.cohesive;
    } else if (
      transitionSimilarity < HOPPING_SIMILARITY ||
      sameClusterShare < HOPPING_CLUSTER_SHARE
    ) {
      label = COHERENCE_LABELS.hopping;
    } else {
      label = COHERENCE_LABELS.mixed;
    }
  }

  return {
    transitions,
    knownTransitions,
    transitionSimilarity,
    sameClusterShare,
    dominantGenreShare: spread.dominantGenreShare,
    entropy: spread.entropy,
    genres: spread.genres.slice(0, 5),
    label,
  };
}

/** The one call the stats route needs: a JSON-safe map plus its coherence. */
export function analyseArtists({
  artists = [],
  artistTags = [],
  listens = [],
  limit = DEFAULT_ARTIST_LIMIT,
  threshold = DEFAULT_EDGE_THRESHOLD,
} = {}) {
  const entries = buildArtistVectors({ artists, artistTags, limit });
  const map = createMap(entries, threshold);
  const coherence = buildCoherence({ listens, entries, map });
  return { map, coherence };
}
