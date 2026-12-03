import { NextResponse } from 'next/server';

import { checkRateLimit, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { getRunId } from '../../../lib/runs';
import { buildStatsView } from '../../../lib/stats';
import { exportFilename, statsChartSvg, statsTableCsv } from '../../../lib/stats-export';
import { validateStatsRange } from '../../../lib/stats-fetch';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

const TABLES = new Set(['topArtists', 'topAlbums', 'topTracks', 'perDay', 'days', 'months']);
const CHARTS = new Set([
  'hours',
  'weekdays',
  'heatmap',
  'matrix',
  'genres',
  'months',
  'cumulative',
]);

function textResponse(message, status = 400) {
  return new NextResponse(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function GETHandler(request) {
  const limit = checkRateLimit({
    name: 'stats-export',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS['stats-export'],
  });
  if (!limit.ok) {
    return new NextResponse('Too many downloads. Try again shortly.', {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds) },
    });
  }

  const params = request.nextUrl.searchParams;
  const range = validateStatsRange({ from: params.get('from'), to: params.get('to') });
  if (!range.ok) return textResponse(range.error, range.status);

  const runId = getRunId(request);
  if (!runId) return textResponse('No cached statistics in this browser.', 404);

  let entry = storage.readStats(runId, range.body.from, range.body.to);
  if (!entry) {
    // The monthly report is also an acceptable source for exports; it never
    // makes a network request and its range must match exactly.
    const cached = await storage.readReportJson(runId);
    if (cached.report) {
      const stats = buildStatsView(cached.report);
      if (stats.hasData && stats.range.from === range.body.from && stats.range.to === range.body.to) {
        entry = { from: range.body.from, to: range.body.to, stats, year: null };
      }
    }
  }
  if (!entry) return textResponse('No cached statistics for that range.', 404);

  const kind = params.get('kind');
  if (kind === 'table') {
    const name = params.get('name');
    if (!TABLES.has(name)) return textResponse('Choose a table to export.');
    const rows =
      name === 'months'
        ? entry.year?.monthly || entry.stats.months || []
        : name === 'days'
          ? entry.stats.perDay
          : entry.stats[name];
    const csv = statsTableCsv({ ...entry.stats, months: rows }, name);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exportFilename({
          name,
          from: range.body.from,
          to: range.body.to,
          extension: 'csv',
        })}"`,
      },
    });
  }

  if (kind === 'chart') {
    const chart = params.get('chart');
    if (!CHARTS.has(chart)) return textResponse('Choose a chart to export.');
    const svg = statsChartSvg(entry.stats, entry.year, chart);
    if (!svg) return textResponse('That chart has no data.', 404);
    return new NextResponse(svg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exportFilename({
          chart,
          from: range.body.from,
          to: range.body.to,
          extension: 'svg',
        })}"`,
      },
    });
  }

  return textResponse('Choose an export kind.');
}

export async function GET(request) {
  try {
    return await GETHandler(request);
  } catch {
    return textResponse('The export failed.', 500);
  }
}
