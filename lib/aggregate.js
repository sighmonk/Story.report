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

function artistDisplayName(artists, artistKey) {
  const entry = artists.get(artistKey);
  return entry ? dominantName(entry.names, entry.key) : '';
}

export function aggregateListeningData(listens, { topArtistsLimit = 10 } = {}) {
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

  const topArtists = [...artists.values()]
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
        artist: artistDisplayName(artists, topAlbumEntry.artistKey),
        name: dominantName(topAlbumEntry.names),
        playcount: topAlbumEntry.playcount,
        albumMbid: topAlbumEntry.albumMbid,
      }
    : null;

  const topTrackEntry = [...tracks.values()].sort(byPlaycount)[0] || null;
  const topTrack = topTrackEntry
    ? {
        key: topTrackEntry.key,
        artist: artistDisplayName(artists, topTrackEntry.artistKey),
        name: dominantName(topTrackEntry.names),
        playcount: topTrackEntry.playcount,
        trackMbid: topTrackEntry.trackMbid,
      }
    : null;

  const topTrackAlbumEntry = topTrackEntry
    ? [...topTrackEntry.albumCounts.values()].sort((left, right) => right.count - left.count)[0]
    : null;

  return {
    monthlyScrobbles: items.length,
    uniqueArtists: artists.size,
    uniqueAlbums: albums.size,
    uniqueTracks: tracks.size,
    topArtists,
    topAlbum,
    topTrack,
    topTrackAlbumName: topTrackAlbumEntry
      ? dominantName(topTrackAlbumEntry.album.names)
      : null,
  };
}
