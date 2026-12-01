import path from 'path';
import { NextResponse } from 'next/server';
import { decideForceFetch } from '../../../lib/generate';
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

export const dynamic = 'force-dynamic';

export async function POST(request) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const { source, font, fontSecondary, bg, accent, from, to, footer, forceFetch, mosaicArtistCount, enableMosaic, enableStatistics, enableTopItems, enableWordCloud, textColorMode, displayName, username, apiKey } = body;

  const sourceId = String(source || '').trim().toLowerCase() === 'lastfm' ? 'lastfm' : 'listenbrainz';

  // This endpoint is public, so a render always uses the visitor's own account.
  // Falling back to the server .env would hand the owner's data to anyone.
  // ListenBrainz needs only a username; Last.fm needs a Pro-backed API key.
  const user = (username || '').trim();
  const key = (apiKey || '').trim();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'A username is required.' },
      { status: 400 }
    );
  }
  if (sourceId === 'lastfm' && !key) {
    return NextResponse.json(
      { ok: false, error: 'A Last.fm API key is required (it needs Last.fm Pro).' },
      { status: 400 }
    );
  }

  const cwd = repoRoot();
  const runId = getRunId(request) || newRunId();
  storage.ensureRunDir(runId);
  // Housekeeping: drop run directories that outlived REPORT_RUN_TTL_HOURS.
  await maybeSweepRuns({ baseDir: storage.runsRoot(), keep: runId });

  const meta = storage.readRunMeta(runId);
  const previousUsername = meta && typeof meta.username === 'string' ? meta.username : null;
  const previousSource = meta && typeof meta.source === 'string' ? meta.source : null;

  // Reuse the cached report.json only for the same account, source and default
  // period: switching either inside one browser must not show data fetched for
  // the previous one. The decision itself is unit tested in lib/generate.js.
  const shouldForce = decideForceFetch({
    forceFetch,
    hasReportJson: storage.reportJsonExists(runId),
    from,
    to,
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
  if (enableMosaic !== undefined) env.REPORT_ENABLE_MOSAIC = String(enableMosaic);
  if (enableStatistics !== undefined) env.REPORT_ENABLE_STATISTICS = String(enableStatistics);
  if (enableTopItems !== undefined) env.REPORT_ENABLE_TOP_ITEMS = String(enableTopItems);
  if (enableWordCloud !== undefined) env.REPORT_ENABLE_WORDCLOUD = String(enableWordCloud);
  if (textColorMode) env.REPORT_TEXT_COLOR_MODE = textColorMode;
  // Label shown in the report header instead of the username.
  if (displayName) env.REPORT_DISPLAY_NAME = displayName;
  env.REPORT_SOURCE = sourceId;
  env.REPORT_USERNAME = user;
  // Only the legacy Last.fm path needs a key; never forward a stale one.
  if (sourceId === 'lastfm') {
    env.REPORT_API_KEY = key;
  } else {
    delete env.REPORT_API_KEY;
  }
  delete env.REPORT_LASTFM_USERNAME;
  delete env.REPORT_LASTFM_API_KEY;

  const result = await enqueueRender({ id: runId, cwd, env, force: shouldForce });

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

  const response = NextResponse.json(result.body, {
    status: result.status,
    headers: result.headers,
  });
  if (getRunId(request) !== runId) {
    response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
  }
  return response;
}