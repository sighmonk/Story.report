import path from 'path';
import { getRunId } from '../../../lib/runs';
import { storage } from '../../../lib/storage';
import { jsonRoute } from '../../../lib/route-error';

export const dynamic = 'force-dynamic';

/**
 * Returns the filenames of the currently generated top-artist / top-album /
 * top-track images for this browser's run (read from its cached report.json).
 * The UI uses these to build "/api/report-assets?file=..." URLs for color
 * extraction.
 */
async function GETHandler(request) {
  const runId = getRunId(request);
  if (!runId) {
    return Response.json(
      { ok: false, error: 'No report generated yet. Generate the report first.' },
      { status: 404 }
    );
  }

  const { exists, report, error } = await storage.readReportJson(runId);

  if (!exists) {
    return Response.json({
      ok: false,
      error: 'No report generated yet. Generate the report first.',
    });
  }

  if (error) {
    return Response.json({ ok: false, error });
  }

  const images = report.images || {};
  const result = {};
  if (images.artistImagePath) result.artist = path.basename(images.artistImagePath);
  if (images.albumImagePath) result.album = path.basename(images.albumImagePath);
  if (images.trackImagePath) result.track = path.basename(images.trackImagePath);

  return Response.json({ ok: true, images: result });
}

export const GET = jsonRoute(GETHandler, 'report-images');
