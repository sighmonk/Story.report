import { maybeSweepRuns } from '../../../lib/retention';
import { getRunId } from '../../../lib/runs';
import { reportFilename } from '../../../lib/share';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

// Serves the PNG rendered for the browser identified by the sr_run cookie.
// Without that cookie there is nothing to serve — the output of another visitor
// must never be exposed.
export async function GET(request) {
  const runId = getRunId(request);
  if (!runId) {
    return Response.json({ ok: false, error: 'No report in this session' }, { status: 404 });
  }

  // Housekeeping on the same throttled schedule as /api/generate, without ever
  // touching the caller's own run.
  await maybeSweepRuns({ baseDir: storage.runsRoot(), keep: runId });

  try {
    const image = await storage.readReportImage(runId);
    const headers = {
      'Content-Type': 'image/png',
      'Content-Length': String(image.byteLength),
      'Cache-Control': 'no-store, max-age=0',
    };
    // ?download=1 is the Download button's direct link: a native attachment
    // keeps iOS WebKit on the page, where a synthetic blob: click does not.
    if (new URL(request.url).searchParams.has('download')) {
      headers['Content-Disposition'] = `attachment; filename="${reportFilename()}"`;
    }
    return new Response(image, { headers });
  } catch {
    return Response.json({ ok: false, error: 'report.png not found' }, { status: 404 });
  }
}