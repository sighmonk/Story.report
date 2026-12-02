import fs from 'fs';

import { getRunId } from '../../../lib/runs';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

const ALLOWED_FILE = /^(report\.pdf|slide-\d+\.png)$/;

// Serves the caller's own wrapped deck files. Like the monthly preview, the run
// id comes from the httpOnly cookie, so a visitor can never read another one.
export async function GET(request) {
  const runId = getRunId({ cookies: request.cookies });
  if (!runId) {
    return Response.json({ ok: false, error: 'No report in this browser.' }, { status: 404 });
  }

  const url = new URL(request.url);
  const year = Number.parseInt(url.searchParams.get('year') || '', 10);
  const name = url.searchParams.get('name') || '';

  if (!Number.isInteger(year) || !ALLOWED_FILE.test(name)) {
    return Response.json({ ok: false, error: 'Unknown file.' }, { status: 400 });
  }

  const file = storage.wrappedFilePath(runId, year, name);
  let data;
  try {
    data = await fs.promises.readFile(file);
  } catch {
    return Response.json({ ok: false, error: 'Not found.' }, { status: 404 });
  }

  const type = name.endsWith('.pdf') ? 'application/pdf' : 'image/png';
  return new Response(data, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': name.endsWith('.pdf')
        ? `inline; filename="story-report-${year}.pdf"`
        : 'inline',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
