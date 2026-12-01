import fs from 'fs';
import path from 'path';
import { getRunId, runDir } from '../../../lib/runs';

export const dynamic = 'force-dynamic';

// Serves the PNG rendered for the browser identified by the sr_run cookie.
// Without that cookie there is nothing to serve — the output of another visitor
// must never be exposed.
export async function GET(request) {
  const runId = getRunId(request);
  if (!runId) {
    return Response.json({ ok: false, error: 'No report in this session' }, { status: 404 });
  }

  const imagePath = path.join(runDir(runId), 'report.png');

  try {
    const image = await fs.promises.readFile(imagePath);
    return new Response(image, {
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(image.byteLength),
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch {
    return Response.json({ ok: false, error: 'report.png not found' }, { status: 404 });
  }
}