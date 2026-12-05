import path from 'path';
import { NextResponse } from 'next/server';
import { enforceDiskBudget } from '../../../lib/disk-budget';
import { decideForceFetch } from '../../../lib/generate';
import { readJsonBody, validateAccountInput, validateReportInput } from '../../../lib/limits';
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

function rateLimited(result) {
  return NextResponse.json(
    {
      ok: false,
      error: `Too many requests. Please try again in ${result.retryAfterSeconds}s.`,
    },
    { status: 429, headers: { 'Retry-After': String(result.retryAfterSeconds) } }
  );
}

function rejected(result) {
  return NextResponse.json({ ok: false, error: result.error }, { status: result.status || 400 });
}

async function POSTHandler(request) {
  const limit = checkRateLimit({
    name: 'generate',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS.generate,
  });
  if (!limit.ok) return rateLimited(limit);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return rejected(parsed);
  const body = parsed.body;

  const sourceId = normalizeSource(body.source);
  const importSource = isImportSource(sourceId);

  // This endpoint is public, so a render always uses the visitor's own account
  // or their own uploaded export. Falling back to the server .env would hand the
  // owner's data to anyone. ListenBrainz, Libre.fm and the import need no key.
  const account = validateAccountInput(
    importSource ? { ...body, username: body.username || 'Spotify export' } : body,
    { requireApiKey: requiresApiKey(sourceId) }
  );
  if (!account.ok) return rejected(account);

  const report = validateReportInput(body);
  if (!report.ok) return rejected(report);

  // Optional Cloudflare Turnstile check: skipped unless the instance sets a
  // secret (see web/lib/turnstile.js).
  const human = await verifyTurnstile({
    token: body.turnstileToken,
    remoteIp: clientKey(request.headers),
  });
  if (!human.ok) {
    return NextResponse.json({ ok: false, error: human.error }, { status: 403 });
  }

  const user = account.body.username;
  const key = account.body.apiKey;
  const { font, fontSecondary, bg, accent, from, to, footer, mosaicArtistCount, wordCloudTagCount, textColorMode, displayName } = report.body;
  const { forceFetch, enableMosaic, enableStatistics, enableTopItems, enableWordCloud, includeTags, timeUnits } = body;
  const {
    enableBusiestDay,
    enableRhythm,
    enableWeekday,
    enableStreak,
    enableGenreBars,
    enableConcentration,
  } = body;

  const cwd = repoRoot();
  const runId = getRunId(request) || newRunId();
  // Housekeeping: drop run directories that outlived REPORT_RUN_TTL_HOURS, then
  // enforce the hard budget before writing anything new for this caller.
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
    return rejected({
      error: 'Import your Spotify export first: the render reads the file uploaded in this browser.',
      status: 400,
    });
  }

  const meta = storage.readRunMeta(runId);
  const previousUsername = meta && typeof meta.username === 'string' ? meta.username : null;
  const previousSource = meta && typeof meta.source === 'string' ? meta.source : null;
  // A wrapped deck shares the run directory, so only a monthly report's range
  // can be compared with the requested one.
  const isMonthlyMeta = meta && meta.period !== 'year';
  const previousFrom = isMonthlyMeta && typeof meta.from === 'string' ? meta.from : null;
  const previousTo = isMonthlyMeta && typeof meta.to === 'string' ? meta.to : null;

  // Reuse the cached report.json only for the same account, source and period:
  // switching any of them must not show data fetched for the previous one, while
  // a module/colour change over the same period re-renders from the cache. The
  // decision itself is unit tested in lib/generate.js.
  const shouldForce = decideForceFetch({
    forceFetch,
    hasReportJson: storage.reportJsonExists(runId),
    from,
    to,
    previousFrom,
    previousTo,
    previousUsername,
    previousSource,
    username: user,
    source: sourceId,
  });

  const env = Object.assign({}, process.env);
  env.REPORT_OUTPUT_DIR = storage.runDir(runId);
  if (!env.REPORT_FONTS_DIR) env.REPORT_FONTS_DIR = path.join(cwd, 'fonts');
  if (font) env.REPORT_FONT = font;
  if (fontSecondary) env.REPORT_FONT_SECONDARY = fontSecondary;
  if (bg) env.REPORT_BG = bg;
  if (accent) env.REPORT_ACCENT = accent;
  if (footer) env.REPORT_FOOTER_TEXT = footer;
  if (from) env.REPORT_DATE_FROM = from;
  if (to) env.REPORT_DATE_TO = to;
  if (mosaicArtistCount) env.REPORT_MOSAIC_ARTIST_COUNT = String(mosaicArtistCount);
  if (wordCloudTagCount) env.REPORT_WORDCLOUD_TAG_COUNT = String(wordCloudTagCount);
  if (includeTags !== undefined) env.REPORT_WORDCLOUD_INCLUDE_TAGS = String(includeTags);
  if (enableMosaic !== undefined) env.REPORT_ENABLE_MOSAIC = String(enableMosaic);
  if (enableStatistics !== undefined) env.REPORT_ENABLE_STATISTICS = String(enableStatistics);
  if (enableTopItems !== undefined) env.REPORT_ENABLE_TOP_ITEMS = String(enableTopItems);
  if (enableWordCloud !== undefined) env.REPORT_ENABLE_WORDCLOUD = String(enableWordCloud);
  if (enableBusiestDay !== undefined) env.REPORT_ENABLE_BUSIEST_DAY = String(enableBusiestDay);
  if (enableRhythm !== undefined) env.REPORT_ENABLE_RHYTHM = String(enableRhythm);
  if (enableWeekday !== undefined) env.REPORT_ENABLE_WEEKDAY = String(enableWeekday);
  if (enableStreak !== undefined) env.REPORT_ENABLE_STREAK = String(enableStreak);
  if (enableGenreBars !== undefined) env.REPORT_ENABLE_GENRE_BARS = String(enableGenreBars);
  if (enableConcentration !== undefined) env.REPORT_ENABLE_CONCENTRATION = String(enableConcentration);
  if (textColorMode) env.REPORT_TEXT_COLOR_MODE = textColorMode;
  if (timeUnits) env.REPORT_TIME_UNITS = timeUnits;
  // Label shown in the report header instead of the username.
  if (displayName) env.REPORT_DISPLAY_NAME = displayName;
  env.REPORT_SOURCE = sourceId;
  env.REPORT_USERNAME = user;
  if (importSource) {
    // The advisory lock on the run directory is the file itself: index.js reads
    // it instead of calling a provider.
    env.REPORT_LISTENS_FILE = storage.importedListensPath(runId);
    delete env.REPORT_API_KEY;
  } else {
    delete env.REPORT_LISTENS_FILE;
    // Only the legacy Last.fm path needs a key; never forward a stale one.
    if (sourceId === 'lastfm') {
      env.REPORT_API_KEY = key;
    } else {
      delete env.REPORT_API_KEY;
    }
  }
  delete env.REPORT_LASTFM_USERNAME;
  delete env.REPORT_LASTFM_API_KEY;

  const startedAt = Date.now();
  logEvent('info', 'render.requested', { source: sourceId, force: shouldForce === true });

  const result = await enqueueRender({ id: runId, cwd, env, force: shouldForce });

  const durationMs = Date.now() - startedAt;
  recordRender({ status: result.status, durationMs });
  logEvent(result.status === 200 ? 'info' : 'error', 'render.finished', {
    source: sourceId,
    status: result.status,
    durationMs,
    superseded: result.body && result.body.superseded === true,
  });

  if (result.status === 200) {
    try {
      storage.writeRunMeta(runId, {
        source: sourceId,
        username: user,
        from: from || '',
        to: to || '',
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // meta is only a cache hint; a failure here must not fail the render
    }
  }

  const response = NextResponse.json(
    {
      ...result.body,
      // The preview needs to know how many pages it can page through; it is the
      // same count /api/report-image reports in X-Report-Pages.
      ...(result.status === 200 ? { pages: storage.reportPages(runId).length || 1 } : {}),
    },
    {
      status: result.status,
      headers: result.headers,
    }
  );
  if (getRunId(request) !== runId) {
    response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
  }
  return response;
}

export const POST = jsonRoute(POSTHandler, 'generate');
