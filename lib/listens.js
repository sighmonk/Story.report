/**
 * Normalised listen model shared by every source adapter.
 *
 * A "listen" is one play. Aggregation only ever looks at the keys, so grouping
 * survives spelling differences across providers and scrobblers:
 *
 * - artistKey  — first MusicBrainz artist id, else the trimmed display name.
 *                Using the first id merges "Röyksopp" with
 *                "Röyksopp feat. Susanne Sundfør" into one artist.
 * - albumKey   — release MusicBrainz id, else artistKey + album name.
 * - trackKey   — recording MusicBrainz id, else artistKey + track name.
 *
 * `listenedAt` is always epoch **milliseconds**, whatever the provider sent
 * (ListenBrainz `listened_at` and Last.fm `date.uts` are seconds), so every
 * consumer can pass it to `new Date()` and compare it with a `…Ms` bound.
 */

// Epoch milliseconds for 2001. Anything small is a seconds timestamp from a
// provider; it is converted so old shapes keep working.
const MS_THRESHOLD = 1e12;

/** Provider timestamp (seconds or milliseconds) as epoch milliseconds. */
export function toListenMs(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return NaN;
  return number < MS_THRESHOLD ? number * 1000 : number;
}

export function artistKeyFor(name, artistMbids) {
  const mbid = (artistMbids || []).find(Boolean);
  return mbid ? String(mbid).toLowerCase() : String(name || '').trim();
}

export function albumKeyFor(artistKey, album, albumMbid) {
  const name = String(album || '').trim();
  if (!name) return null;
  return albumMbid ? String(albumMbid).toLowerCase() : `${artistKey}|||${name}`;
}

export function trackKeyFor(artistKey, track, trackMbid) {
  const name = String(track || '').trim();
  if (!name) return null;
  return trackMbid ? String(trackMbid).toLowerCase() : `${artistKey}|||${name}`;
}

/**
 * Builds a normalised listen, or returns null when the entry cannot be used
 * (no artist, no track name or no valid timestamp).
 */
export function createListen({
  listenedAt,
  artist,
  artistMbids = [],
  album = null,
  albumMbid = null,
  track,
  trackMbid = null,
  durationMs = null,
  artworkUrl = null,
}) {
  const artistName = String(artist || '').trim();
  const trackName = String(track || '').trim();
  const timestamp = toListenMs(listenedAt);

  if (!artistName || !trackName || !Number.isFinite(timestamp)) {
    return null;
  }

  const artistKey = artistKeyFor(artistName, artistMbids);
  const albumName = String(album || '').trim() || null;
  const duration = Number(durationMs);

  return {
    listenedAt: timestamp,
    artist: artistName,
    artistKey,
    artistMbids: (artistMbids || []).filter(Boolean).map((mbid) => String(mbid).toLowerCase()),
    album: albumName,
    albumKey: albumKeyFor(artistKey, albumName, albumMbid),
    albumMbid: albumMbid ? String(albumMbid).toLowerCase() : null,
    track: trackName,
    trackKey: trackKeyFor(artistKey, trackName, trackMbid),
    trackMbid: trackMbid ? String(trackMbid).toLowerCase() : null,
    durationMs: Number.isFinite(duration) && duration > 0 ? duration : null,
    artworkUrl: artworkUrl || null,
  };
}
