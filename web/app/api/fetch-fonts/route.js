import { spawn } from 'child_process';
import path from 'path';

import { clearFontCache } from '../../../lib/fonts-cache';
import { checkRateLimit, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { jsonRoute } from '../../../lib/route-error';

export const dynamic = 'force-dynamic';

const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Triggers a download of the bundled Google Fonts (see scripts/fetch-fonts.js)
 * so users can populate the font catalog on servers/containers that only ship a
 * couple of system fonts.
 *
 * Downloading is an operator action: it writes into fonts/ and can pull hundreds
 * of megabytes. It stays disabled unless ALLOW_FONT_DOWNLOAD=true, runs one at a
 * time, and is killed when it exceeds FONT_DOWNLOAD_TIMEOUT_MS.
 *
 * POST body: { force?: boolean }  — force re-downloads every font. Only honoured
 * when ALLOW_FONT_DOWNLOAD_FORCE=true.
 * Returns:   { ok: true, output } or { ok: false, error }
 */

// Single-flight: a second request while a download runs joins the same promise
// instead of starting a second writer in fonts/.
let activeDownload = null;

function timeoutMs(env = process.env) {
  const parsed = Number.parseInt(env.FONT_DOWNLOAD_TIMEOUT_MS ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

function runDownload({ cwd, force }) {
  const node = process.execPath;
  const script = path.join(cwd, 'scripts', 'fetch-fonts.js');
  const args = [script];
  if (force) args.push('--force');

  return new Promise((resolve) => {
    const child = spawn(node, args, { cwd });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({
        status: 500,
        body: { ok: false, error: `The font download exceeded ${Math.round(timeoutMs() / 1000)}s.` },
      });
    }, timeoutMs());

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (error) => {
      finish({ status: 500, body: { ok: false, error: error.message } });
    });

    child.on('close', (code) => {
      if (code === 0) {
        finish({ status: 200, body: { ok: true, output: stdout.trim() } });
      } else {
        finish({
          status: 500,
          body: { ok: false, error: (stderr || stdout || `exit ${code}`).trim() },
        });
      }
    });
  });
}

function respond(result) {
  return Response.json(result.body, { status: result.status });
}

async function POSTHandler(request) {
  if (process.env.ALLOW_FONT_DOWNLOAD !== 'true') {
    return Response.json(
      {
        ok: false,
        error:
          'Downloading fonts is disabled on this instance. Set ALLOW_FONT_DOWNLOAD=true to enable it.',
      },
      { status: 403 }
    );
  }

  const limit = checkRateLimit({
    name: 'font-download',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS['font-download'],
  });
  if (!limit.ok) {
    return Response.json(
      { ok: false, error: `Too many download requests. Please try again in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  if (!activeDownload) {
    let body = {};
    try {
      body = (await request.json()) || {};
    } catch {
      body = {};
    }
    const force = body.force === true && process.env.ALLOW_FONT_DOWNLOAD_FORCE === 'true';
    const cwd = path.resolve(process.cwd(), '..');
    activeDownload = runDownload({ cwd, force }).finally(() => {
      activeDownload = null;
    });
  }

  // A joined run returns the same result instead of starting a second writer.
  const result = await activeDownload;
  // The next /api/fonts listing must see the new files even when the operator
  // did not allow a manual refresh.
  if (result.status === 200) clearFontCache();
  return respond(result);
}

export const POST = jsonRoute(POSTHandler, 'fetch-fonts');

