/**
 * Discovery suggestions for `/stats` and the yearly deck.
 *
 * Pure selection rules plus one small orchestrator that calls the optional
 * source-adapter methods. Nothing here feeds the report's totals: a suggestion
 * is metadata, not a play, and a failing slot is dropped instead of failing the
 * page or the render.
 */

export const ARTIST_PLAY_FLOOR = 3;
export const ARTIST_PLAY_SHARE = 0.02;
export const TOP_ARTIST_EXCLUSION = 20;

/** Provider names differ in case, accents and punctuation; compare this form. */
export function normalizeEntityName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Plays below this count count as "barely played" for the artist slot. */
export function artistPlayLimit(plays) {
  return Math.max(ARTIST_PLAY_FLOOR, Math.ceil((Number(plays) || 0) * ARTIST_PLAY_SHARE));
}

function playCountsByArtist(listens) {
  const names = new Map();
  const mbids = new Map();
  for (const listen of Array.isArray(listens) ? listens : []) {
    const name = normalizeEntityName(listen?.artist);
    if (name) names.set(name, (names.get(name) || 0) + 1);
    for (const mbid of listen?.artistMbids || []) {
      const key = String(mbid).toLowerCase();
      mbids.set(key, (mbids.get(key) || 0) + 1);
    }
  }
  return { names, mbids };
}

function topArtistKeys(topArtists) {
  const names = new Set();
  const mbids = new Set();
  for (const artist of (Array.isArray(topArtists) ? topArtists : []).slice(0, TOP_ARTIST_EXCLUSION)) {
    const name = normalizeEntityName(artist?.name);
    if (name) names.add(name);
    for (const mbid of artist?.artistMbids || []) mbids.add(String(mbid).toLowerCase());
  }
  return { names, mbids };
}

/**
 * A similar artist the listener barely played: outside the top 20 and below
 * `max(3, 2% of the period's plays)`, preferring zero plays.
 */
export function selectArtistSuggestion({
  candidates = [],
  listens = [],
  topArtists = [],
  plays = listens.length,
} = {}) {
  const limit = artistPlayLimit(plays);
  const top = topArtistKeys(topArtists);
  const counts = playCountsByArtist(listens);
  const seen = new Set();

  const ranked = (Array.isArray(candidates) ? candidates : [])
    .filter((candidate) => {
      const name = normalizeEntityName(candidate?.name);
      if (!name || seen.has(name)) return false;
      seen.add(name);
      const mbid = String(candidate?.artistMbid || '').toLowerCase();
      if (top.names.has(name) || (mbid && top.mbids.has(mbid))) return false;
      const played = counts.names.get(name) ?? (mbid ? counts.mbids.get(mbid) : 0) ?? 0;
      candidate.played = played;
      return played < limit;
    })
    .sort((left, right) => {
      const zero = (entry) => (entry.played === 0 ? 1 : 0);
      return zero(right) - zero(left) || (Number(right.score) || 0) - (Number(left.score) || 0);
    });

  const picked = ranked[0];
  if (!picked) return null;

  return {
    kind: 'artist',
    name: picked.name,
    artist: picked.name,
    mbid: String(picked.artistMbid || '').toLowerCase() || null,
    imageUrl: picked.imageUrl || null,
    plays: picked.played,
    reason: picked.seed ? `Similar to ${picked.seed}` : 'Similar to your top artists',
  };
}

/**
 * A release by a top artist (or the suggested artist) with zero plays in the
 * range and absent from the period's album list.
 */
export function selectAlbumSuggestion({ candidates = [], listens = [], topAlbums = [] } = {}) {
  const known = new Set();
  const remember = (artist, album) => {
    const name = normalizeEntityName(album);
    if (!name) return;
    known.add(`${normalizeEntityName(artist)}|${name}`);
    known.add(name);
  };
  for (const listen of Array.isArray(listens) ? listens : []) {
    remember(listen?.artist, listen?.album);
  }
  for (const album of Array.isArray(topAlbums) ? topAlbums : []) {
    remember(album?.artist, album?.name);
  }

  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const name = normalizeEntityName(candidate?.name);
    if (!name || known.has(name)) continue;
    if (known.has(`${normalizeEntityName(candidate?.artist)}|${name}`)) continue;
    return {
      kind: 'album',
      name: candidate.name,
      artist: candidate.artist || null,
      year: Number(candidate.year) || null,
      mbid: candidate.mbid || null,
      deezerId: candidate.deezerId || null,
      imageUrl: candidate.imageUrl || null,
      reason: candidate.artist ? `From ${candidate.artist}` : 'From a top artist',
    };
  }
  return null;
}

/**
 * A recording that does not occur in the range, matched by MBID first and by
 * the normalised artist + title second.
 */
export function selectTrackSuggestion({ candidates = [], listens = [] } = {}) {
  const knownMbids = new Set();
  const knownKeys = new Set();
  for (const listen of Array.isArray(listens) ? listens : []) {
    if (listen?.trackMbid) knownMbids.add(String(listen.trackMbid).toLowerCase());
    const name = normalizeEntityName(listen?.track);
    if (name) knownKeys.add(`${normalizeEntityName(listen?.artist)}|${name}`);
  }

  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const name = normalizeEntityName(candidate?.name);
    if (!name) continue;
    const mbid = String(candidate?.recordingMbid || '').toLowerCase();
    if (mbid && knownMbids.has(mbid)) continue;
    if (knownKeys.has(`${normalizeEntityName(candidate?.artist)}|${name}`)) continue;
    return {
      kind: 'track',
      name: candidate.name,
      artist: candidate.artist || null,
      mbid: mbid || null,
      release: candidate.release || null,
      imageUrl: candidate.imageUrl || null,
      reason: candidate.seed ? `Like ${candidate.seed}` : 'Recommended for you',
    };
  }
  return null;
}

async function safe(callback) {
  try {
    return await callback();
  } catch {
    return null;
  }
}

async function resolveArtist({ source, topArtists, listens, plays }) {
  const seeds = (Array.isArray(topArtists) ? topArtists : [])
    .filter((artist) => (artist?.artistMbids || []).length)
    .slice(0, 5)
    .map((artist) => ({ name: artist.name, artistMbid: artist.artistMbids[0] }));
  if (!seeds.length) return null;

  const candidates = await source.getSimilarArtists({ seeds });
  const picked = selectArtistSuggestion({ candidates, listens, topArtists, plays });
  if (!picked) return null;

  const artwork = await safe(() =>
    source.getArtistArtwork?.({ name: picked.name, artistMbid: picked.mbid })
  );
  return { ...picked, imageUrl: picked.imageUrl || (Array.isArray(artwork) ? artwork[0] || null : null) };
}

async function resolveAlbum({ source, topArtists, artist, listens, topAlbums }) {
  if (typeof source.getArtistAlbums !== 'function') return null;

  const seeds = [topArtists[0], artist ? { name: artist.name } : null]
    .filter((seed) => seed?.name)
    .slice(0, 2);

  for (const seed of seeds) {
    const candidates = await safe(() => source.getArtistAlbums({ name: seed.name }));
    if (!candidates?.length) continue;
    const picked = selectAlbumSuggestion({ candidates, listens, topAlbums });
    if (picked) return picked;
  }
  return null;
}

async function resolveTrack({ source, topArtists, listens }) {
  const pick = (metadata, seed = null) =>
    selectTrackSuggestion({
      candidates: (Array.isArray(metadata) ? metadata : []).map((entry) => ({ ...entry, seed })),
      listens,
    });

  if (typeof source.getRecommendedTracks === 'function') {
    const recommended = await safe(() => source.getRecommendedTracks({ count: 10 }));
    if (recommended?.length) {
      const metadata = await safe(() =>
        source.getRecordingMetadata({ mbids: recommended.slice(0, 5).map((entry) => entry.recordingMbid) })
      );
      const picked = pick(metadata);
      if (picked) return picked;
    }
  }

  if (typeof source.getRadioRecordings === 'function') {
    const seed = (Array.isArray(topArtists) ? topArtists : []).find(
      (artist) => (artist?.artistMbids || []).length
    );
    if (seed) {
      const radio = await safe(() => source.getRadioRecordings({ seedMbid: seed.artistMbids[0] }));
      if (radio?.length) {
        const metadata = await safe(() =>
          source.getRecordingMetadata({ mbids: radio.slice(0, 5).map((entry) => entry.recordingMbid) })
        );
        return pick(metadata, seed.name);
      }
    }
  }

  return null;
}

/**
 * Up to three suggestions — artist, album, track. Returns `null` when the
 * source cannot answer, and always resolves (a failing slot is dropped).
 */
export async function buildDiscovery({ source, aggregate, listens } = {}) {
  if (!source || typeof source.getSimilarArtists !== 'function') return null;

  const topArtists = Array.isArray(aggregate?.topArtists) ? aggregate.topArtists : [];
  const topAlbums = Array.isArray(aggregate?.topAlbums) ? aggregate.topAlbums : [];
  const plays = Array.isArray(listens) ? listens.length : 0;

  const artist = await safe(() => resolveArtist({ source, topArtists, listens, plays }));
  const [album, track] = await Promise.all([
    safe(() => resolveAlbum({ source, topArtists, artist, listens, topAlbums })),
    safe(() => resolveTrack({ source, topArtists, listens })),
  ]);

  const suggestions = [artist, album, track].filter(Boolean);
  return suggestions.length ? { suggestions } : null;
}
