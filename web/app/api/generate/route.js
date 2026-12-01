import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { enqueueRender } from '../../../lib/render-queue';
import {
  RUN_COOKIE,
  ensureRunDir,
  getRunId,
  newRunId,
  repoRoot,
  runCookieOptions,
} from '../../../lib/runs';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const { font, fontSecondary, bg, accent, from, to, footer, forceFetch, mosaicArtistCount, enableMosaic, enableStatistics, enableTopItems, enableWordCloud, textColorMode, displayName, username, apiKey } = body;

  // This endpoint is public, so a render always uses the visitor's own Last.fm
  // account. Falling back to the server .env would hand the owner's data (and
  // API quota) to anyone who opens the page.
  const user = (username || '').trim();
  const key = (apiKey || '').trim();
  if (!user || !key) {
    return NextResponse.json(
      { ok: false, error: 'Both username and API key are required.' },
      { status: 400 }
    );
  }

  const cwd = repoRoot();
  const runId = getRunId(request) || newRunId();
  const outputDir = ensureRunDir(runId);
  const reportJsonPath = path.join(outputDir, 'report.json');
  const metaPath = path.join(outputDir, 'run.json');

  let meta = null;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  } catch {
    meta = null;
  }
  const previousUsername = meta && typeof meta.username === 'string' ? meta.username : null;

  // Reuse the cached report.json only for the same account: switching usernames
  // inside one browser must not show the previous account's cached data.
  const shouldForce =
    Boolean(forceFetch) ||
    !fs.existsSync(reportJsonPath) ||
    Boolean(from) ||
    Boolean(to) ||
    previousUsername !== user;

  const env = Object.assign({}, process.env);
  env.REPORT_OUTPUT_DIR = outputDir;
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
  // Label shown in the report header instead of the Last.fm username.
  if (displayName) env.REPORT_DISPLAY_NAME = displayName;
  env.REPORT_LASTFM_USERNAME = user;
  env.REPORT_LASTFM_API_KEY = key;

  const result = await enqueueRender({ cwd, env, force: shouldForce });

  if (result.status === 200) {
    try {
      fs.writeFileSync(
        metaPath,
        `${JSON.stringify({ username: user, from: from || '', to: to || '', updatedAt: new Date().toISOString() }, null, 2)}\n`
      );
    } catch {
      // meta is only a cache hint; a failure here must not fail the render
    }
  }

  const response = NextResponse.json(result.body, { status: result.status });
  if (getRunId(request) !== runId) {
    response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
  }
  return response;
}