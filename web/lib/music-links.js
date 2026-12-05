/**
 * External links for the artists, albums and tracks shown on `/stats`.
 *
 * Pure URL building only: no network call, no provider metadata. Exact
 * identifiers win (a Deezer id or a MusicBrainz MBID), the name-based Last.fm
 * page is the fallback, and a Deezer search URL keeps a playable destination
 * available for every row.
 */

const DEEZER = 'https://www.deezer.com';
const MUSICBRAINZ = 'https://musicbrainz.org';
const LASTFM = 'https://www.last.fm';

const KINDS = new Set(['artist', 'album', 'track']);

// The three services name the same entities differently.
const MUSICBRAINZ_KINDS = { artist: 'artist', album: 'release', track: 'recording' };

function text(value) {
  return String(value ?? '').trim();
}

// Last.fm addresses paths with `+` for spaces (and `%2B` for a literal plus).
function lastfmSegment(value) {
  return encodeURIComponent(text(value)).replace(/%20/g, '+');
}

export function lastfmUrl(kind, entity = {}) {
  if (!KINDS.has(kind)) return null;
  const name = lastfmSegment(entity.name);
  if (!name) return null;
  if (kind === 'artist') return `${LASTFM}/music/${name}`;
  const artist = lastfmSegment(entity.artist);
  if (!artist) return null;
  if (kind === 'album') return `${LASTFM}/music/${artist}/${name}`;
  return `${LASTFM}/music/${artist}/_/${name}`;
}

/** The entity page when an id is known, otherwise Deezer's search results. */
export function deezerUrl(kind, entity = {}) {
  if (!KINDS.has(kind)) return null;
  const id = text(entity.deezerId);
  if (id) return `${DEEZER}/${kind}/${encodeURIComponent(id)}`;
  const parts = kind === 'artist' ? [entity.name] : [entity.artist, entity.name];
  const query = parts.map(text).filter(Boolean).join(' ');
  return query ? `${DEEZER}/search/${encodeURIComponent(query)}` : null;
}

export function musicbrainzUrl(kind, mbid) {
  if (!KINDS.has(kind)) return null;
  const id = text(mbid);
  return id ? `${MUSICBRAINZ}/${MUSICBRAINZ_KINDS[kind]}/${encodeURIComponent(id)}` : null;
}

/**
 * Up to two links per row: Deezer (exact or search) and then the most precise
 * metadata page — MusicBrainz when an MBID exists, Last.fm otherwise.
 */
export function entityLinks(kind, entity = {}) {
  const name = text(entity.name);
  if (!KINDS.has(kind) || !name) return [];

  const links = [];
  const deezer = deezerUrl(kind, entity);
  if (deezer) {
    links.push({ service: 'deezer', label: 'Deezer', href: deezer, title: `Open ${name} on Deezer` });
  }

  const musicbrainz = musicbrainzUrl(kind, entity.mbid);
  if (musicbrainz) {
    links.push({
      service: 'musicbrainz',
      label: 'MusicBrainz',
      href: musicbrainz,
      title: `Open ${name} on MusicBrainz`,
    });
    return links;
  }

  const lastfm = lastfmUrl(kind, entity);
  if (lastfm) {
    links.push({ service: 'lastfm', label: 'Last.fm', href: lastfm, title: `Open ${name} on Last.fm` });
  }
  return links;
}

/** The listener's public profile on the selected source. */
export function profileUrl(source, username) {
  const user = text(username);
  if (!user) return null;
  if (source === 'lastfm') return `${LASTFM}/user/${encodeURIComponent(user)}`;
  if (source === 'listenbrainz') return `https://listenbrainz.org/user/${encodeURIComponent(user)}/`;
  if (source === 'librefm') return `https://libre.fm/user/${encodeURIComponent(user)}`;
  // A Spotify export has no profile page.
  return null;
}

/** The MusicBrainz tag page for a genre name (`acid jazz` →`/tag/acid%20jazz`). */
export function tagUrl(name) {
  const tag = text(name);
  return tag ? `${MUSICBRAINZ}/tag/${encodeURIComponent(tag)}` : null;
}
