import fs from 'fs';
import path from 'path';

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
    { ok: true, version: readVersion() },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
