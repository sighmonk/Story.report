import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

/**
 * Returns the filenames of the currently generated top-artist / top-album /
 * top-track images (read from the cached report.json). The UI uses these to
 * build "/api/report-assets?file=..." URLs for color extraction.
 */
export async function GET() {
  const cwd = path.resolve(process.cwd(), '..');
  const reportJsonPath = path.join(cwd, 'generated', 'report.json');

  if (!fs.existsSync(reportJsonPath)) {
    return Response.json({
      ok: false,
      error: 'No report generated yet. Generate the report first.',
    });
  }

  let report;
  try {
    report = JSON.parse(await fs.promises.readFile(reportJsonPath, 'utf-8'));
  } catch {
    return Response.json({ ok: false, error: 'Could not read report.json' });
  }

  const images = report.images || {};
  const result = {};
  if (images.artistImagePath) result.artist = path.basename(images.artistImagePath);
  if (images.albumImagePath) result.album = path.basename(images.albumImagePath);
  if (images.trackImagePath) result.track = path.basename(images.trackImagePath);

  return Response.json({ ok: true, images: result });
}
