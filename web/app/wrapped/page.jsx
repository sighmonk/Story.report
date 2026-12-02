import { cookies } from 'next/headers';

import SiteFooter from '../../components/SiteFooter';
import Wrapped from '../../components/Wrapped';
import { getRunId } from '../../lib/runs';
import { storage } from '../../lib/storage';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Story.report — yearly wrapped',
  description:
    'A yearly wrapped deck of 1080×1920 slides: overview, top artists, albums and tracks, genres and rhythm, exported as PDF or PNGs.',
};

const EARLIEST_YEAR = 2005;

function resolveYear(value, currentYear) {
  const year = Number.parseInt(value, 10);
  if (!Number.isInteger(year) || year < EARLIEST_YEAR || year > currentYear) return null;
  return year;
}

export default async function WrappedPage({ searchParams }) {
  const params = (await searchParams) || {};
  const currentYear = new Date().getFullYear();
  const year = resolveYear(params.year, currentYear) ?? currentYear - 1;

  const runId = getRunId({ cookies: await cookies() });
  const slides =
    runId && storage.wrappedExists(runId, year) ? storage.wrappedSlides(runId, year) : [];

  const years = [];
  for (let option = currentYear; option >= EARLIEST_YEAR; option -= 1) years.push(option);

  return (
    <main style={{ minHeight: '100vh' }}>
      <Wrapped initialYear={year} years={years} slides={slides} />
      <SiteFooter />
    </main>
  );
}
