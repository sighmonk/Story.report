import { cookies } from 'next/headers';

import SiteFooter from '../../components/SiteFooter';
import Wrapped from '../../components/Wrapped';
import { getRunId } from '../../lib/runs';
import { storage } from '../../lib/storage';
import { defaultWrappedYear, resolveYear, yearOptions } from '../../lib/wrapped';
import { statsRangeForYear } from '../../lib/stats-period';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Story.report — yearly wrapped',
  description:
    'A yearly wrapped deck of twelve 1080×1920 slides: a cover collage, a year-in-numbers summary, the monthly report drawn for a whole year, top artists, albums and tracks with artwork, discovery suggestions, genres, months, a listening clock with a year heatmap, records and a shareable closing card, exported as PDF or PNGs.',
};

export default async function WrappedPage({ searchParams }) {
  const params = (await searchParams) || {};
  const currentYear = defaultWrappedYear();
  const year = resolveYear(params.year, currentYear) ?? currentYear;

  const runId = getRunId({ cookies: await cookies() });
  const slides =
    runId && storage.wrappedExists(runId, year) ? storage.wrappedSlides(runId, year) : [];
  const statsRange = statsRangeForYear(year);

  return (
    <main style={{ minHeight: '100vh' }}>
      <Wrapped
        initialYear={year}
        years={yearOptions(currentYear)}
        slides={slides}
        statsHref={statsRange ? `/stats?from=${statsRange.from}&to=${statsRange.to}` : null}
      />
      <SiteFooter />
    </main>
  );
}
