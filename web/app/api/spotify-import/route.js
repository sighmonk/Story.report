import zlib from 'zlib';
import { NextResponse } from 'next/server';

import { SPOTIFY_MAX_LISTENS, readImportPayload } from '../../../../lib/spotify-history.js';
import { checkRateLimit, clientKey, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { maybeSweepRuns } from '../../../lib/retention';
import { RUN_COOKIE, getRunId, newRunId, runCookieOptions } from '../../../lib/runs';
import { jsonRoute } from '../../../lib/route-error';
import { storage } from '../../../lib/storage';
import { verifyTurnstile } from '../../../lib/turnstile';

export const dynamic = 'force-dynamic';

// A lifetime export compacts to a few megabytes; the browser gzips it before
// sending, so this is the compressed ceiling. The decompressed JSON is bounded
// separately below.
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

function maxBytes(env = process.env) {
  const parsed = Number.parseInt(env?.IMPORT_MAX_BYTES ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_BYTES;
}

function rejected(error, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

function summary(payload) {
  if (!payload) return null;
  return {
    label: payload.label,
    count: payload.count,
    from: payload.from,
    to: payload.to,
  };
}

/**
 * Reads the uploaded body. A browser that supports `CompressionStream` sends
 * gzip, which keeps a lifetime export around a megabyte on the wire; anything
 * else falls back to plain JSON.
 */
async function readBody(request, ceiling) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > ceiling) {
    return { ok: false, error: 'The upload is too large.', status: 413 };
  }

  let buffer;
  try {
    buffer = Buffer.from(await request.arrayBuffer());
  } catch {
    return { ok: false, error: 'The upload could not be read.', status: 400 };
  }
  if (buffer.length > ceiling) {
    return { ok: false, error: 'The upload is too large.', status: 413 };
  }

  let text;
  try {
    text =
      request.headers.get('content-encoding') === 'gzip'
        ? zlib.gunzipSync(buffer, { maxOutputLength: ceiling * 20 }).toString('utf8')
        : buffer.toString('utf8');
  } catch {
    return { ok: false, error: 'The compressed upload could not be read.', status: 400 };
  }

  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'The upload is not valid JSON.', status: 400 };
  }
}

async function POSTHandler(request) {
  const limit = checkRateLimit({
    name: 'spotify-import',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS['spotify-import'],
  });
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: `Too many imports. Please try again in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const parsed = await readBody(request, maxBytes());
  if (!parsed.ok) return rejected(parsed.error, parsed.status);

  const uploaded = readImportPayload(parsed.body, { maxListens: SPOTIFY_MAX_LISTENS });
  if (!uploaded.ok) return rejected(uploaded.error);

  const human = await verifyTurnstile({
    token: parsed.body.turnstileToken,
    remoteIp: clientKey(request.headers),
  });
  if (!human.ok) return rejected(human.error, 403);

  const runId = getRunId(request) || newRunId();
  await maybeSweepRuns({ baseDir: storage.runsRoot(), keep: runId });
  storage.ensureRunDir(runId);
  storage.writeImportedListens(runId, uploaded.body);
  // The old preview was rendered from a different history.
  storage.deleteReportJson(runId);

  try {
    const meta = storage.readRunMeta(runId) || {};
    storage.writeRunMeta(runId, {
      ...meta,
      source: 'spotify-import',
      username: uploaded.body.label,
      importedAt: new Date().toISOString(),
      importedCount: uploaded.body.count,
      importedFrom: uploaded.body.from,
      importedTo: uploaded.body.to,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // meta is only a prefill hint
  }

  const response = NextResponse.json({ ok: true, imported: summary(uploaded.body) });
  if (getRunId(request) !== runId) {
    response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
  }
  return response;
}

/** The import this browser already holds, so the page can skip the picker. */
async function GETHandler(request) {
  const runId = getRunId(request);
  if (!runId) return NextResponse.json({ ok: true, imported: null });

  const payload = storage.readImportedListens(runId);
  return NextResponse.json({ ok: true, imported: summary(payload) });
}

export const GET = jsonRoute(GETHandler, 'spotify-import');
export const POST = jsonRoute(POSTHandler, 'spotify-import');
