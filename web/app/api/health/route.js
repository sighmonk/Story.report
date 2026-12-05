import fs from 'fs';
import path from 'path';
import { diskBudgetConfig, measureRuns } from '../../../lib/disk-budget';
import { maxJsonBytes } from '../../../lib/limits';
import { renderMetricsSnapshot } from '../../../lib/metrics';
import { rateLimitConfig } from '../../../lib/rate-limit';
import { queueStats } from '../../../lib/render-queue';
import { jsonRoute } from '../../../lib/route-error';
import { storage } from '../../../lib/storage';
import { createUsageCache } from '../../../lib/usage-cache';

export const dynamic = 'force-dynamic';

// The healthcheck and uptime monitors poll this endpoint; without the cache
// every poll walked the whole generated/runs/ tree.
const HEALTH_USAGE_TTL_MS = 15_000;
const readRunUsage = createUsageCache({ ttlMs: HEALTH_USAGE_TTL_MS });

function readVersion() {
  try {
    const pkgPath = path.resolve(process.cwd(), '..', 'package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
}

async function diskUsage() {
  const runsRoot = storage.runsRoot();
  const { runs, totalBytes } = await readRunUsage(() => measureRuns(runsRoot));

  let freeBytes = null;
  try {
    const stats = await fs.promises.statfs(runsRoot);
    freeBytes = stats.bavail * stats.bsize;
  } catch {
    // statfs is not available on every platform; the field stays null.
  }

  return { runs: runs.length, bytes: totalBytes, freeBytes };
}

// Backward compatible: ok/version/queue/storage.driver keep their meaning, the
// new fields let an uptime monitor alert before the box fills up.
async function GETHandler() {
  const budget = diskBudgetConfig();
  return Response.json(
    {
      ok: true,
      version: readVersion(),
      queue: queueStats(),
      storage: {
        driver: storage.driver,
        ...(await diskUsage()),
        maxRuns: budget.maxRuns,
        maxBytes: budget.maxBytes,
      },
      limits: {
        maxJsonBytes: maxJsonBytes(),
        rateLimitWindowMs: rateLimitConfig(process.env, 'generate', 30).windowMs,
      },
      metrics: renderMetricsSnapshot(),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export const GET = jsonRoute(GETHandler, 'health');
