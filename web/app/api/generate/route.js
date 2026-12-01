import fs from 'fs';
import path from 'path';
import { enqueueRender } from '../../../lib/render-queue';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const { font, fontSecondary, bg, accent, from, to, footer, forceFetch, mosaicArtistCount, enableMosaic, enableStatistics, enableTopItems, enableWordCloud, textColorMode, displayName, username, apiKey } = body;

  const cwd = path.resolve(process.cwd(), '..');
  const reportJsonPath = path.join(cwd, 'generated', 'report.json');

  // Determine if we should use --force flag
  // Use --force if: forceFetch is true OR report.json doesn't exist OR date range overrides are provided
  const shouldForce = Boolean(forceFetch) || !fs.existsSync(reportJsonPath) || Boolean(from) || Boolean(to);

  const env = Object.assign({}, process.env);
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
  // Optional per-run Last.fm credentials coming from the web form.
  if (username) env.REPORT_LASTFM_USERNAME = username;
  if (apiKey) env.REPORT_LASTFM_API_KEY = apiKey;

  const result = await enqueueRender({ cwd, env, force: shouldForce });
  return Response.json(result.body, { status: result.status });
}
