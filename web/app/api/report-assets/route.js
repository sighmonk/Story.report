import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export async function GET(request) {
  const file = request.nextUrl.searchParams.get('file');
  if (!file) {
    return Response.json({ ok: false, error: 'Missing file parameter' }, { status: 400 });
  }

  const assetsDir = path.resolve(process.cwd(), '..', 'generated', 'assets');
  // Only allow the file basename (prevents directory traversal)
  const safeName = path.basename(file);
  const filePath = path.join(assetsDir, safeName);

  let image;
  try {
    image = await fs.promises.readFile(filePath);
  } catch {
    return Response.json({ ok: false, error: 'Asset not found' }, { status: 404 });
  }

  const ext = path.extname(safeName).toLowerCase();
  return new Response(image, {
    headers: {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': String(image.byteLength),
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
