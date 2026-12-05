import { createListen } from './listens.js';

/**
 * Shared model for a Spotify "Download your data" export.
 *
 * Two shapes exist and both are supported:
 *
 * - Extended streaming history — `{ ts, ms_played, master_metadata_track_name,
 *   master_metadata_album_artist_name, master_metadata_album_album_name }`.
 * - The older account-data stream — `{ endTime, artistName, trackName,
 *   msPlayed }`, where `endTime` is local time without a zone.
 *
 * The browser compacts a whole export once and uploads it, so the tuples below
 * are the storage and wire format: `[listenedAt, artist, album, track, msPlayed]`.
 */

export const SPOTIFY_IMPORT_VERSION = 1;

// Spotify counts a stream from 30 seconds; matching that keeps the numbers
// comparable with a Last.fm or ListenBrainz scrobble instead of counting every
// skip as a play.
export const SPOTIFY_MIN_MS_PLAYED = 30_000;

// A lifetime export can be large; this caps memory on both sides.
export const SPOTIFY_MAX_LISTENS = 300_000;

const LOCAL_END_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Epoch milliseconds from either export shape.
 *
 * The extended export sends UTC ISO strings, the legacy one sends local time
 * without a zone, so the legacy shape is parsed as local rather than left to
 * `Date.parse` (which would silently pick a different zone).
 */
export function spotifyTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value * 1000;
  }
  const raw = text(value);
  if (!raw) return NaN;

  const local = raw.match(LOCAL_END_TIME);
  if (local) {
    const [, year, month, day, hour, minute, second = '0'] = local;
    return new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second)
    ).getTime();
  }

  return Date.parse(raw);
}

/**
 * Maps one stream record of either export shape onto a normalised listen, or
 * returns null for a podcast episode, a skipped play or an unusable entry.
 */
export function spotifyStreamToListen(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // Podcast episodes carry an episode name/URI and no track metadata.
  if (raw.episode_name || raw.spotify_episode_uri || raw.episodeName) return null;

  const msPlayed = Number(raw.ms_played ?? raw.msPlayed ?? 0);
  if (!Number.isFinite(msPlayed) || msPlayed < SPOTIFY_MIN_MS_PLAYED) return null;

  const artist = text(
    raw.master_metadata_album_artist_name ?? raw.artistName ?? raw.artist_name
  );
  const track = text(raw.master_metadata_track_name ?? raw.trackName ?? raw.track_name);
  const album =
    text(raw.master_metadata_album_album_name ?? raw.albumName ?? raw.album_name) || null;

  return createListen({
    listenedAt: spotifyTimestamp(raw.ts ?? raw.endTime ?? raw.end_time),
    artist,
    album,
    track,
    // `ms_played` is the time actually spent on the track, which is exactly the
    // listening time the report should add up.
    durationMs: msPlayed,
  });
}

/** The wire/storage tuple of a normalised listen. */
export function compactListen(listen) {
  if (!listen) return null;
  return [
    listen.listenedAt,
    listen.artist,
    listen.album || null,
    listen.track,
    Math.round(Number(listen.durationMs) || 0),
  ];
}

/** Rebuilds a normalised listen from its tuple; invalid tuples return null. */
export function listenFromTuple(tuple) {
  if (!Array.isArray(tuple) || tuple.length < 4) return null;
  const [listenedAt, artist, album, track, msPlayed] = tuple;
  return createListen({
    listenedAt,
    artist,
    album: typeof album === 'string' ? album : null,
    track,
    durationMs: Number(msPlayed) || null,
  });
}

/** Sorted, de-duplicated listens for a compact payload. */
export function sortListens(listens) {
  const seen = new Set();
  const unique = [];
  for (const listen of [...(listens || [])].sort((left, right) => left.listenedAt - right.listenedAt)) {
    const key = `${listen.listenedAt}|${listen.artistKey}|${listen.trackKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(listen);
  }
  return unique;
}

/** Payload the browser uploads once and every later render reads. */
export function buildImportPayload(listens, { label = 'Spotify export' } = {}) {
  const unique = sortListens(listens);
  return {
    version: SPOTIFY_IMPORT_VERSION,
    label,
    listens: unique.map(compactListen),
    from: unique.length ? new Date(unique[0].listenedAt).toISOString() : null,
    to: unique.length ? new Date(unique[unique.length - 1].listenedAt).toISOString() : null,
    count: unique.length,
  };
}

/**
 * Validates an uploaded payload. Returns `{ ok: true, body }` with normalised
 * tuples and the range they cover, or `{ ok: false, error }`.
 */
export function readImportPayload(body, { maxListens = SPOTIFY_MAX_LISTENS } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'The import must be a JSON object.' };
  }
  if (body.version !== SPOTIFY_IMPORT_VERSION) {
    return { ok: false, error: 'Unsupported import format. Rebuild it with this version of the page.' };
  }
  if (!Array.isArray(body.listens)) {
    return { ok: false, error: 'The import carries no listens.' };
  }
  if (body.listens.length > maxListens) {
    return {
      ok: false,
      error: `The import has more than ${maxListens.toLocaleString('en')} plays. Choose a shorter export.`,
    };
  }

  const listens = [];
  for (const tuple of body.listens) {
    const listen = listenFromTuple(tuple);
    if (listen) listens.push(compactListen(listen));
  }
  if (!listens.length) {
    return { ok: false, error: 'No play in that export is long enough to count (30 seconds).' };
  }

  const sorted = listens.sort((left, right) => left[0] - right[0]);
  const label = text(body.label).slice(0, 64) || 'Spotify export';
  return {
    ok: true,
    body: {
      version: SPOTIFY_IMPORT_VERSION,
      label,
      listens: sorted,
      from: new Date(sorted[0][0]).toISOString(),
      to: new Date(sorted[sorted.length - 1][0]).toISOString(),
      count: sorted.length,
    },
  };
}
