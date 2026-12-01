import { spawn } from 'child_process';
import path from 'path';

export const dynamic = 'force-dynamic';

/**
 * Triggers a download of the bundled Google Fonts (see scripts/fetch-fonts.js)
 * so users can populate the font catalog on servers/containers that only ship a
 * couple of system fonts.
 *
 * POST body: { force?: boolean }  — force re-downloads every font.
 * Returns:   { ok: true, output } or { ok: false, error }
 */
export async function POST(request) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const { force } = body;
  const cwd = path.resolve(process.cwd(), '..');
  const node = process.execPath;
  const script = path.join(cwd, 'scripts', 'fetch-fonts.js');

  const args = [script];
  if (force) {
    args.push('--force');
  }

  return new Promise((resolve) => {
    const child = spawn(node, args, { cwd });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (error) => {
      resolve(Response.json({ ok: false, error: error.message }, { status: 500 }));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve(Response.json({ ok: true, output: stdout.trim() }));
      } else {
        resolve(
          Response.json(
            { ok: false, error: (stderr || stdout || `exit ${code}`).trim() },
            { status: 500 }
          )
        );
      }
    });
  });
}
