import path from 'path';
import { getRunId } from '../../../lib/runs';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export async function GET(request) {
  const runId = getRunId(request);
  if (!runId) {
    return Response.json({ ok: false, error: 'No report in this session' }, { status: 404 });
  }

  const file = request.nextUrl.searchParams.get('file');
  if (!file) {
    return Response.json({ ok: false, error: 'Missing file parameter' }, { status: 400 });
  }

  let asset;
  try {
    asset = await storage.readAsset(runId, file);
  } catch {
    return Response.json({ ok: false, error: 'Asset not found' }, { status: 404 });
  }

  const ext = path.extname(asset.name).toLowerCase();
  return new Response(asset.data, {
    headers: {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': String(asset.data.byteLength),
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}