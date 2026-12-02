/**
 * Provider-agnostic aggregation of a normalised listen list.
 *
 * Everything the report shows is derived from the listens inside the requested
 * window, so the numbers stay consistent across sources.
 */

function ensure(map, key, create) {
  let entry = map.get(key);
  if (!entry) {
    entry = create();
    map.set(key, entry);
  }
  return entry;
}

function bumpName(names, name) {
  if (!name) return;
  names.set(name, (names.get(name) || 0) + 1);
}

// Most frequent spelling wins; ties keep the first one seen.
function dominantName(names, fallback = '') {
  let best = fallback;
  let bestCount = -1;
  for (const [name, count] of names) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

function byPlaycount(left, right) {
  return right.playcount - left.playcount;
}

function normalizeArtistNameKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// The same artist can arrive under two keys when some listens carry an MBID and
// others do not ("Boards of Canada" both as an mbid and as a name). Merging them
// keeps the mosaic, the top items and the word cloud counting each artist once.
function mergeArtistsByName(artists) {
  const merged = new Map();
  const byKey = new Map();

  for (const entry of artists.values()) {
    const mergeKey = normalizeArtistNameKey(dominantName(entry.names, entry.key));
    const existing = merged.get(mergeKey);

    if (!existing) {
      merged.set(mergeKey, entry);
      byKey.set(entry.key, entry);
      continue;
    }

    existing.playcount += entry.playcount;
    for (const [name, count] of entry.names) {
      existing.names.set(name, (existing.names.get(name) || 0) + count);
    }
    for (const mbid of entry.artistMbids) {
      if (!existing.artistMbids.includes(mbid)) existing.artistMbids.push(mbid);
    }
    byKey.set(entry.key, existing);
  }

  const entries = [...merged.values()];
  for (const entry of entries) {
    // Prefer the MusicBrainz id as the identity once one is known.
    if (entry.artistMbids.length) entry.key = entry.artistMbids[0];
  }

  return { entries, byKey };
}

export function aggregateListeningData(
  listens,
  { topArtistsLimit = 10, topAlbumsLimit = 10, topTracksLimit = 10 } = {}
) {
  const items = listens || [];
  const artists = new Map();
  const albums = new Map();
  const tracks = new Map();

  for (const listen of items) {
    const artist = ensure(artists, listen.artistKey, () => ({
      key: listen.artistKey,
      playcount: 0,
      names: new Map(),
      artistMbids: [],
    }));
    artist.playcount += 1;
    bumpName(artist.names, listen.artist);
    for (const mbid of listen.artistMbids || []) {
      if (!artist.artistMbids.includes(mbid)) artist.artistMbids.push(mbid);
    }

    let album = null;
    if (listen.albumKey) {
      album = ensure(albums, listen.albumKey, () => ({
        key: listen.albumKey,
        artistKey: listen.artistKey,
        playcount: 0,
        names: new Map(),
        albumMbid: null,
      }));
      album.playcount += 1;
      bumpName(album.names, listen.album);
      if (!album.albumMbid && listen.albumMbid) album.albumMbid = listen.albumMbid;
    }

    const track = ensure(tracks, listen.trackKey, () => ({
      key: listen.trackKey,
      artistKey: listen.artistKey,
      playcount: 0,
      names: new Map(),
      albumCounts: new Map(),
      trackMbid: null,
    }));
    track.playcount += 1;
    bumpName(track.names, listen.track);
    if (!track.trackMbid && listen.trackMbid) track.trackMbid = listen.trackMbid;

    if (album) {
      const albumForTrack = track.albumCounts.get(album.key);
      if (albumForTrack) {
        albumForTrack.count += 1;
      } else {
        track.albumCounts.set(album.key, { album, count: 1 });
      }
    }
  }

  const { entries: artistEntries, byKey: artistsByKey } = mergeArtistsByName(artists);
  const artistFor = (artistKey) => {
    const entry = artistsByKey.get(artistKey);
    return entry ? dominantName(entry.names, entry.key) : '';
  };

  const topArtists = artistEntries
    .sort(byPlaycount)
    .slice(0, topArtistsLimit)
    .map((entry, index) => ({
      rank: index + 1,
      key: entry.key,
      name: dominantName(entry.names, entry.key),
      playcount: entry.playcount,
      artistMbids: entry.artistMbids,
    }));

  const topAlbumEntry = [...albums.values()].sort(byPlaycount)[0] || null;
  const topAlbum = topAlbumEntry
    ? {
        key: topAlbumEntry.key,
        artist: artistFor(topAlbumEntry.artistKey),
        name: dominantName(topAlbumEntry.names),
        playcount: topAlbumEntry.playcount,
        albumMbid: topAlbumEntry.albumMbid,
      }
    : null;

  const topTrackEntry = [...tracks.values()].sort(byPlaycount)[0] || null;
  const topTrack = topTrackEntry
    ? {
        key: topTrackEntry.key,
        artist: artistFor(topTrackEntry.artistKey),
        name: dominantName(topTrackEntry.names),
        playcount: topTrackEntry.playcount,
        trackMbid: topTrackEntry.trackMbid,
      }
    : null;

  const topTrackAlbumEntry = topTrackEntry
    ? [...topTrackEntry.albumCounts.values()].sort((left, right) => right.count - left.count)[0]
    : null;

  // Ranked lists for the yearly deck; the monthly template keeps using the
  // single topAlbum/topTrack fields above.
  const topAlbums = [...albums.values()]
    .sort(byPlaycount)
    .slice(0, topAlbumsLimit)
    .map((entry, index) => ({
      rank: index + 1,
      key: entry.key,
      artist: artistFor(entry.artistKey),
      name: dominantName(entry.names),
      playcount: entry.playcount,
      albumMbid: entry.albumMbid,
    }));

  const topTracks = [...tracks.values()]
    .sort(byPlaycount)
    .slice(0, topTracksLimit)
    .map((entry, index) => ({
      rank: index + 1,
      key: entry.key,
      artist: artistFor(entry.artistKey),
      name: dominantName(entry.names),
      playcount: entry.playcount,
      trackMbid: entry.trackMbid,
    }));

  return {
    monthlyScrobbles: items.length,
    uniqueArtists: artistEntries.length,
    uniqueAlbums: albums.size,
    uniqueTracks: tracks.size,
    topArtists,
    topAlbum,
    topTrack,
    topTrackAlbumName: topTrackAlbumEntry
      ? dominantName(topTrackAlbumEntry.album.names)
      : null,
    topAlbums,
    topTracks,
  };
}
