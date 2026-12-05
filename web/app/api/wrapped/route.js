import path from 'path';
import { NextResponse } from 'next/server';

import { enforceDiskBudget } from '../../../lib/disk-budget';
import { readJsonBody, validateAccountInput } from '../../../lib/limits';
import { logEvent } from '../../../lib/log';
import { recordRender } from '../../../lib/metrics';
import { checkRateLimit, clientKey, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { enqueueRender } from '../../../lib/render-queue';
import { maybeSweepRuns } from '../../../lib/retention';
import {
  RUN_COOKIE,
  getRunId,
  newRunId,
  repoRoot,
  runCookieOptions,
} from '../../../lib/runs';
import { storage } from '../../../lib/storage';
import { isImportSource, normalizeSource, requiresApiKey } from '../../../lib/sources';
import { verifyTurnstile } from '../../../lib/turnstile';
import { jsonRoute } from '../../../lib/route-error';

export const dynamic = 'force-dynamic';

const EARLIEST_YEAR = 2005;

function resolveYear(value) {
  const year = Number.parseInt(value, 10);
  const current = new Date().getFullYear();
  if (!Number.isInteger(year) || year < EARLIEST_YEAR || year > current) return null;
  return year;
}

function rejected(error, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

/**
 * Renders the yearly wrapped deck for the visitor's own account.
 *
 * POST body: { year, source, username, apiKey?, font?, fontSecondary?, bg?,
 *              accent?, displayName?, turnstileToken? }
 */
async function POSTHandler(request) {
  const limit = checkRateLimit({
    name: 'wrapped',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS.generate,
  });
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: `Too many renders. Please try again in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return rejected(parsed.error);

  const body = parsed.body;
  const year = resolveYear(body.year);
  if (!year) return rejected(`Choose a year between ${EARLIEST_YEAR} and ${new Date().getFullYear()}.`);

  const sourceId = normalizeSource(body.source);
  const importSource = isImportSource(sourceId);
  const account = validateAccountInput(
    importSource ? { ...body, username: body.username || 'Spotify export' } : body,
    { requireApiKey: requiresApiKey(sourceId) }
  );
  if (!account.ok) return rejected(account.error);

  const human = await verifyTurnstile({
    token: body.turnstileToken,
    remoteIp: clientKey(request.headers),
  });
  if (!human.ok) return rejected(human.error, 403);

  const runId = getRunId(request) || newRunId();
  await maybeSweepRuns({ baseDir: storage.runsRoot(), keep: runId });
  const budget = await enforceDiskBudget({ baseDir: storage.runsRoot(), keep: runId });
  if (!budget.ok) {
    return NextResponse.json(
      { ok: false, error: budget.reason },
      { status: 503, headers: { 'Retry-After': '60' } }
    );
  }
  storage.ensureRunDir(runId);

  if (importSource && !storage.importedListensExists(runId)) {
    return rejected(
      'Import your Spotify export first: the deck reads the file uploaded in this browser.'
    );
  }

  const cwd = repoRoot();
  const env = Object.assign({}, process.env);
  env.REPORT_OUTPUT_DIR = storage.runDir(runId);
  env.REPORT_PERIOD = 'year';
  env.REPORT_YEAR = String(year);
  env.REPORT_SOURCE = sourceId;
  env.REPORT_USERNAME = account.body.username;
  if (!env.REPORT_FONTS_DIR) env.REPORT_FONTS_DIR = path.join(cwd, 'fonts');
  if (body.font) env.REPORT_FONT = String(body.font).slice(0, 80);
  if (body.fontSecondary) env.REPORT_FONT_SECONDARY = String(body.fontSecondary).slice(0, 80);
  if (/^#[0-9a-fA-F]{6}$/.test(body.bg || '')) env.REPORT_BG = body.bg;
  if (/^#[0-9a-fA-F]{6}$/.test(body.accent || '')) env.REPORT_ACCENT = body.accent;
  if (body.displayName) env.REPORT_DISPLAY_NAME = String(body.displayName).slice(0, 40);
  if (importSource) {
    env.REPORT_LISTENS_FILE = storage.importedListensPath(runId);
    delete env.REPORT_API_KEY;
  } else if (sourceId === 'lastfm') {
    delete env.REPORT_LISTENS_FILE;
    env.REPORT_API_KEY = account.body.apiKey;
  } else {
    delete env.REPORT_LISTENS_FILE;
    delete env.REPORT_API_KEY;
  }
  delete env.REPORT_LASTFM_USERNAME;
  delete env.REPORT_LASTFM_API_KEY;

  const startedAt = Date.now();
  logEvent('info', 'wrapped.requested', { source: sourceId, year });
  const result = await enqueueRender({ id: runId, cwd, env, force: false });
  const durationMs = Date.now() - startedAt;
  recordRender({ status: result.status, durationMs });
  logEvent(result.status === 200 ? 'info' : 'error', 'wrapped.finished', {
    source: sourceId,
    year,
    status: result.status,
    durationMs,
  });

  if (result.status === 200) {
    try {
      storage.writeRunMeta(runId, {
        source: sourceId,
        username: account.body.username,
        period: 'year',
        year: String(year),
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // meta is only a cache hint
    }
  }

  const response = NextResponse.json(
    {
      ...result.body,
      year,
      slides: result.status === 200 ? storage.wrappedSlides(runId, year).length : 0,
    },
    { status: result.status, headers: result.headers }
  );
  if (getRunId(request) !== runId) {
    response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
  }
  return response;
}

export const POST = jsonRoute(POSTHandler, 'wrapped');
