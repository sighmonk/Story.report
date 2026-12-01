import { cookies } from 'next/headers';
import Generator from '../../components/Generator';
import { epochRangeToMonths } from '../../lib/months';
import { getRunId } from '../../lib/runs';
import { storage } from '../../lib/storage';

export const metadata = {
  title: 'Story.report — generator',
  description: 'Build a 1080×1920 Instagram Story report from your ListenBrainz or Last.fm listening data.',
};

// The page reads the caller's run cookie to mark the months that already have a
// cached report, so it cannot be prerendered.
export const dynamic = 'force-dynamic';

export default async function GeneratorPage() {
  // getRunId() expects a request-like object, so wrap the cookie store.
  const runId = getRunId({ cookies: await cookies() });

  let cachedMonths = [];
  if (runId) {
    try {
      const { exists, report } = await storage.readReportJson(runId);
      if (exists && report) cachedMonths = epochRangeToMonths(report.monthRange);
    } catch {
      // A cache hint must never break the generator page.
      cachedMonths = [];
    }
  }

  return <Generator cachedMonths={cachedMonths} />;
}
