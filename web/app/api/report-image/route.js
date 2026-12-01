import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const root = path.resolve(process.cwd(), '..');
  const imagePath = path.join(root, 'generated', 'report.png');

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
