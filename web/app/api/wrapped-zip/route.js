import fs from 'fs';

import { getRunId } from '../../../lib/runs';
import { storage } from '../../../lib/storage';
import { EARLIEST_YEAR, defaultWrappedYear } from '../../../lib/wrapped';
import { createZip } from '../../../lib/zip';

export const dynamic = 'force-dynamic';

// One archive instead of thirteen browser downloads: mobile browsers block a
// burst of programmatic downloads and a single file is easier to keep.
export async function GET(request) {
  const runId = getRunId({ cookies: request.cookies });
  if (!runId) {
    return Response.json({ ok: false, error: 'No report in this browser.' }, { status: 404 });
  }

  const url = new URL(request.url);
  const year = Number.parseInt(url.searchParams.get('year') || '', 10);
  const currentYear = defaultWrappedYear();
  if (!Number.isInteger(year) || year < EARLIEST_YEAR || year > currentYear) {
    return Response.json({ ok: false, error: 'Unknown year.' }, { status: 400 });
  }

  const slides = storage.wrappedSlides(runId, year);
  if (!slides.length) {
    return Response.json({ ok: false, error: 'No deck for this year.' }, { status: 404 });
  }

  try {
    const entries = ['report.pdf', ...slides].map((name) => ({
      name: `story-report-${year}-${name}`,
      data: fs.readFileSync(storage.wrappedFilePath(runId, year, name)),
    }));
    const zip = createZip(entries);
    return new Response(zip, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="story-report-${year}.zip"`,
        'Content-Length': String(zip.length),
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch {
    return Response.json({ ok: false, error: 'Not found.' }, { status: 404 });
  }
}
