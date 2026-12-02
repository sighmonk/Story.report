import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

import { readFontCache, writeFontCache } from '../../../lib/fonts-cache';
import { checkRateLimit, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { jsonRoute } from '../../../lib/route-error';

export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Returns the font faces Typst can actually render on this machine
 * (output of `typst fonts`). The web UI uses this to hide catalog fonts
 * that Typst cannot resolve, so every offered font works on the image.
 *
 * Bundled Google Fonts (see scripts/fetch-fonts.js) are included via
 * --font-path so servers with few system fonts can still offer a rich catalog.
 * A successful `/api/fetch-fonts` clears the cache, so the count and the
 * dropdown refresh without `ALLOW_FONT_REFRESH`.
 *
 * The response also tells the UI whether this instance accepts a download
 * (`canDownload`) and a manual refresh (`canRefresh`), so the button can be
 * hidden instead of failing with a 403 on a locked-down deployment.
 *
 * Query params:
 *   ?refresh=1   Bypass the in-memory cache. Only allowed when the operator sets
 *                ALLOW_FONT_REFRESH=true: listing fonts spawns a process, so an
 *                anonymous refresh loop could starve every render.
 */

function resolveFontsDir() {
  const root = path.resolve(process.cwd(), '..');
  const configured = process.env.REPORT_FONTS_DIR;
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(root, configured);
  }
  return path.join(root, 'fonts');
}

function timeoutMs(env = process.env) {
  const parsed = Number.parseInt(env.FONT_LIST_TIMEOUT_MS ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

async function listFonts(fontsDir) {
  const args = ['fonts'];
  if (fs.existsSync(fontsDir)) args.push('--font-path', fontsDir);

  // execFile (not execSync) keeps the event loop free while Typst scans the font
  // directories, so health checks and other renders keep answering.
  const { stdout } = await execFileAsync('typst', args, {
    encoding: 'utf-8',
    maxBuffer: 8 * 1024 * 1024,
    timeout: timeoutMs(),
    windowsHide: true,
  });

  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function payload(fontsDir) {
  const canDownload = process.env.ALLOW_FONT_DOWNLOAD === 'true';
  const canRefresh = process.env.ALLOW_FONT_REFRESH === 'true';
  return { ok: true, fontsDir, canDownload, canRefresh };
}

async function listAndCache(fontsDir) {
  const hasBundledFonts = fs.existsSync(fontsDir);
  const fonts = await listFonts(fontsDir);
  const value = { ...payload(hasBundledFonts ? fontsDir : null), fonts };
  writeFontCache(value);
  return value;
}

async function GETHandler(request) {
  const refreshParam = request.nextUrl.searchParams.get('refresh');
  const refresh = refreshParam === '1' || refreshParam === 'true';

  if (refresh) {
    if (process.env.ALLOW_FONT_REFRESH !== 'true') {
      return Response.json(
        {
          ok: false,
          error:
            'Refreshing the font catalogue is disabled on this instance (set ALLOW_FONT_REFRESH=true).',
        },
        { status: 403 }
      );
    }
    const limit = checkRateLimit({
      name: 'font-refresh',
      headers: request.headers,
      defaultMax: RATE_LIMIT_DEFAULTS['font-refresh'],
    });
    if (!limit.ok) {
      return Response.json(
        { ok: false, error: `Too many refreshes. Please try again in ${limit.retryAfterSeconds}s.` },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }
  }

  const fontsDir = resolveFontsDir();

  if (!refresh) {
    const cached = readFontCache();
    if (cached) return Response.json(cached);
  }

  try {
    return Response.json(await listAndCache(fontsDir));
  } catch (error) {
    return Response.json({
      ok: false,
      error: `Could not list Typst fonts: ${error.message}`,
    });
  }
}

export const GET = jsonRoute(GETHandler, 'fonts');

