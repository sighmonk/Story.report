/**
 * Finds the listens of one album inside a cached `report.json`.
 *
 * The showcase demo needs the cover of an album that is not the top one: the
 * listens carry the Cover Art Archive URL (and the release MBID) of every
 * track, so the album's artwork can be resolved without another search. The
 * comparison is accent- and case-insensitive because Last.fm imports and
 * ListenBrainz both vary the casing of the same release.
 */

export function normalizeAlbumKey(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function findAlbumListens(listens, { artist, album }) {
  const artistKey = normalizeAlbumKey(artist);
  const albumKey = normalizeAlbumKey(album);
  if (!artistKey || !albumKey) return [];
  return (listens || []).filter(
    (listen) =>
      normalizeAlbumKey(listen.artist) === artistKey &&
      normalizeAlbumKey(listen.album) === albumKey
  );
}

/**
 * Returns the artwork sources of an album, in the order the generator tries
 * them: the artwork carried by the listens, then the release MBID.
 */
export function albumCoverSources(listens, album) {
  const matches = findAlbumListens(listens, album);
  const artworkUrl = matches.find((listen) => listen.artworkUrl)?.artworkUrl || null;
  const albumMbid = matches.find((listen) => listen.albumMbid)?.albumMbid || null;
  return { artworkUrl, albumMbid, plays: matches.length };
}
