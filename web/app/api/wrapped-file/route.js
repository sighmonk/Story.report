import fs from 'fs';

import { getRunId } from '../../../lib/runs';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

const ALLOWED_FILE = /^(report\.pdf|slide-\d+\.png)$/;
// The deck's artwork, so the wrapped form can preset the accent from it.
const ALLOWED_ASSET = /^assets\/[a-z0-9._-]+\.(png|jpe?g|gif|webp)$/i;

function contentTypeFor(name) {
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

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
  const isAsset = ALLOWED_ASSET.test(name);

  if (!Number.isInteger(year) || (!ALLOWED_FILE.test(name) && !isAsset)) {
    return Response.json({ ok: false, error: 'Unknown file.' }, { status: 400 });
  }

  const file = isAsset
    ? storage.wrappedAssetPath(runId, year, name)
    : storage.wrappedFilePath(runId, year, name);
  let data;
  try {
    data = await fs.promises.readFile(file);
  } catch {
    return Response.json({ ok: false, error: 'Not found.' }, { status: 404 });
  }

  return new Response(data, {
    headers: {
      'Content-Type': contentTypeFor(name),
      'Content-Disposition': name.endsWith('.pdf')
        ? `inline; filename="story-report-${year}.pdf"`
        : 'inline',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
