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

  // `?page=N` picks one page of a report that needed more than one; the count
  // goes back in `X-Report-Pages` so the preview can show "1 / 2" up front.
  const params = new URL(request.url).searchParams;
  const pages = Math.max(1, storage.reportPages(runId).length);
  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isInteger(requested) ? requested : 1;
  if (page < 1 || page > pages) {
    return Response.json({ ok: false, error: 'That page does not exist' }, { status: 404 });
  }

  try {
    const image = await storage.readReportImage(runId, page);
    const headers = {
      'Content-Type': 'image/png',
      'Content-Length': String(image.byteLength),
      'Cache-Control': 'no-store, max-age=0',
      'X-Report-Pages': String(pages),
    };
    // ?download=1 is the Download button's direct link: a native attachment
    // keeps iOS WebKit on the page, where a synthetic blob: click does not.
    if (new URL(request.url).searchParams.has('download')) {
      headers['Content-Disposition'] =
        `attachment; filename="${reportFilename(new Date(), page, pages)}"`;
    }
    return new Response(image, { headers });
  } catch {
    return Response.json({ ok: false, error: 'report.png not found' }, { status: 404 });
  }
}