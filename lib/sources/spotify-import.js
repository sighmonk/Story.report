import fs from 'fs';
import zlib from 'zlib';

import { MissingCredentialsError } from './errors.js';
import { listenFromTuple } from '../spotify-history.js';
import { toListenMs } from '../listens.js';
import { combineTagWeights } from './tag-weights.js';
import { isGenreTag } from './genres.js';
import { normalizeArtistName } from './listenbrainz.js';
import { createDeezerArtwork } from './deezer-artwork.js';
import { createMusicbrainzTags } from './musicbrainz-tags.js';

const DEFAULT_LABEL = 'Spotify export';

function readPayload(file) {
  const raw = fs.readFileSync(file);
  const json = file.endsWith('.gz') ? zlib.gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  return JSON.parse(json);
}

function rangeBounds(from, to) {
  const fromMs = Number.isFinite(Number(from)) ? toListenMs(from) : -Infinity;
  // The window ends on a whole second in one provider and on a millisecond in
  // another, so the last second is included rather than clipped.
  const toMs = Number.isFinite(Number(to)) ? toListenMs(to) + 999 : Infinity;
  return { fromMs, toMs };
}

/**
 * Source adapter for a Spotify "Download your data" export.
 *
 * The browser parses the ZIP and uploads one compact history per run, so this
 * adapter never calls Spotify: it reads `generated/runs/<runId>/listens/…`,
 * filters the requested window and borrows artwork and genre tags from the
 * public Deezer and MusicBrainz APIs.
 */
export function createSpotifyImportSource({ username, listensFile, cacheDir } = {}) {
  const file = String(listensFile || process.env.REPORT_LISTENS_FILE || '').trim();
  const label = String(username || '').trim() || DEFAULT_LABEL;

  let cached = null;
  let cachedKey = '';

  function payload() {
    if (!file) {
      throw new MissingCredentialsError(
        'Import your Spotify history first: this source reads the export uploaded in this browser.'
      );
    }

    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      throw new MissingCredentialsError(
        'The imported Spotify history for this browser is gone. Import the export again.'
      );
    }

    const key = `${file}:${stat.mtimeMs}:${stat.size}`;
    if (cached && cachedKey === key) return cached;

    try {
      cached = readPayload(file);
    } catch {
      throw new MissingCredentialsError(
        'The imported Spotify history could not be read. Import the export again.'
      );
    }
    cachedKey = key;
    return cached;
  }

  function allListens() {
    const data = payload();
    const listens = [];
    for (const tuple of Array.isArray(data?.listens) ? data.listens : []) {
      const listen = listenFromTuple(tuple);
      if (listen) listens.push(listen);
    }
    return listens;
  }

  function displayName() {
    return String(payload()?.label || '').trim() || label;
  }

  // Created lazily: a tag-free run must not touch the network at all.
  let artwork = null;
  let tags = null;

  function artworkClient() {
    if (!artwork) artwork = createDeezerArtwork({ cacheDir });
    return artwork;
  }

  function tagClient() {
    if (!tags) tags = createMusicbrainzTags({ cacheDir });
    return tags;
  }

  async function tagEntries(artists = []) {
    const targets = (artists || []).slice(0, 50).filter((artist) => artist?.name);
    if (!targets.length) return [];
    const resolved = await tagClient().tagsForArtists(targets);
    return targets.map((artist) => ({
      name: artist.name,
      tags: resolved.get(normalizeArtistName(artist.name)) || [],
      playcount: artist.playcount || 1,
    }));
  }

  return {
    id: 'spotify-import',
    requiresApiKey: false,

    async getUserInfo() {
      const listens = allListens();
      const name = displayName();
      return {
        username: name,
        totalListens: listens.length,
        realname: name,
        country: '',
      };
    },

    async getListens({ from, to } = {}) {
      const { fromMs, toMs } = rangeBounds(from, to);
      return allListens().filter(
        (listen) => listen.listenedAt >= fromMs && listen.listenedAt <= toMs
      );
    },

    async getArtistArtwork({ name }) {
      return name ? artworkClient().artistImage(name) : [];
    },

    async getAlbumArtwork({ artist, name }) {
      return artist && name ? artworkClient().albumCover(artist, name) : [];
    },

    async getTrackArtwork({ artist, name }) {
      // The export has no track image; the release cover is the right stand-in.
      return artist && name ? artworkClient().albumCover(artist, name) : [];
    },

    async getArtistTags(artists = []) {
      return tagEntries(artists);
    },

    async getTopTags(artists = []) {
      const entries = await tagEntries(artists);
      const playcounts = new Map((artists || []).map((artist) => [artist.name, artist.playcount || 1]));
      return combineTagWeights(entries, playcounts, 50);
    },

    // MusicBrainz tags are not pre-classified, so the genre vocabulary splits
    // them for the "also include tags" switch the cloud offers.
    async getTagPool(artists = []) {
      const entries = await tagEntries(artists);
      const playcounts = new Map((artists || []).map((artist) => [artist.name, artist.playcount || 1]));
      const ranked = combineTagWeights(entries, playcounts, 50);
      return {
        genres: ranked.filter((tag) => isGenreTag(tag.name)),
        tags: ranked.filter((tag) => !isGenreTag(tag.name)),
      };
    },
  };
}
