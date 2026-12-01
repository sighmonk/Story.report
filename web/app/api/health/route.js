import fs from 'fs';
import path from 'path';
import { queueStats } from '../../../lib/render-queue';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

function readVersion() {
  try {
    const pkgPath = path.resolve(process.cwd(), '..', 'package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function GET() {
  return Response.json(
    {
      ok: true,
      version: readVersion(),
      queue: queueStats(),
      storage: { driver: storage.driver },
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
