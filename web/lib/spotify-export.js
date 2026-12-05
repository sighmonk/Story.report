import { strFromU8, unzip } from 'fflate';

import {
  SPOTIFY_MAX_LISTENS,
  buildImportPayload,
  sortListens,
  spotifyStreamToListen,
} from '../../lib/spotify-history.js';

/**
 * Browser side of the Spotify export import.
 *
 * The ZIP is unpacked and compacted in the visitor's browser: only the compact
 * history (a few hundred kilobytes to a few megabytes) is uploaded, and it is
 * gzipped on the way out. Nothing here runs on the server.
 */

// Extended streaming history: Streaming_History_Audio_2021_2022.json.
// Account data: StreamingHistory0.json / StreamingHistory_music_0.json.
// Video and podcast files are not music and are skipped.
const HISTORY_FILE = /streaming[_ ]?history[_ ]?(?:audio|music)?.*\.json$/i;
const SKIP_FILE = /video|podcast/i;

export function isSpotifyHistoryFile(name) {
  const base = String(name || '').split('/').pop() || '';
  if (!base.toLowerCase().endsWith('.json')) return false;
  if (SKIP_FILE.test(base)) return false;
  return HISTORY_FILE.test(base);
}

function streamArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Normalises raw stream objects into the payload every later render reads.
 * Returns the payload plus what was dropped, so the UI can say it out loud.
 */
export function buildPayloadFromStreams(streams, { label = 'Spotify export' } = {}) {
  const listens = [];
  let skipped = 0;

  for (const raw of streams || []) {
    const listen = spotifyStreamToListen(raw);
    if (listen) listens.push(listen);
    else skipped += 1;
  }

  const unique = sortListens(listens);
  // Keep the most recent plays when a lifetime export exceeds the upload cap.
  const truncated = unique.length > SPOTIFY_MAX_LISTENS;
  const kept = truncated ? unique.slice(unique.length - SPOTIFY_MAX_LISTENS) : unique;
  const payload = buildImportPayload(kept, { label });

  return {
    payload,
    stats: {
      total: unique.length,
      kept: kept.length,
      skipped,
      truncated,
    },
  };
}

function unzipHistory(buffer) {
  return new Promise((resolve, reject) => {
    unzip(buffer, { filter: (entry) => isSpotifyHistoryFile(entry.name) }, (error, files) => {
      if (error) reject(error);
      else resolve(files || {});
    });
  });
}

/** Raw stream objects of one file: the export ZIP, or an already extracted JSON. */
export async function readSpotifyFile(file) {
  const name = String(file?.name || '');

  if (!/\.zip$/i.test(name)) {
    const value = JSON.parse(await file.text());
    return streamArray(value);
  }

  let files;
  try {
    files = await unzipHistory(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error(
      'That ZIP could not be read. Pick the ZIP Spotify emailed you, or extract it and pick the JSON files.'
    );
  }

  const streams = [];
  for (const [entryName, data] of Object.entries(files)) {
    if (!isSpotifyHistoryFile(entryName)) continue;
    try {
      streams.push(...streamArray(JSON.parse(strFromU8(data))));
    } catch {
      // A single unreadable entry must not throw away the rest of the export.
    }
  }

  if (!streams.length) {
    throw new Error(
      'No streaming history was found in that ZIP. Request "Extended streaming history" from Spotify and use that download.'
    );
  }
  return streams;
}

/** Reads every picked file and builds one payload. */
export async function buildPayloadFromFiles(files, { label = 'Spotify export' } = {}) {
  const streams = [];
  for (const file of files || []) {
    streams.push(...(await readSpotifyFile(file)));
  }
  if (!streams.length) {
    throw new Error('Those files carry no Spotify streaming history.');
  }
  return buildPayloadFromStreams(streams, { label });
}

/**
 * Gzips the payload when the browser can (every current browser can), so a
 * lifetime export crosses the network at a fraction of its size.
 */
export async function encodePayload(payload) {
  const json = JSON.stringify(payload);
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = new Blob([json])
        .stream()
        .pipeThrough(new CompressionStream('gzip'));
      return { body: await new Response(compressed).arrayBuffer(), encoding: 'gzip' };
    } catch {
      // Fall through to the plain body.
    }
  }
  return { body: json, encoding: '' };
}
