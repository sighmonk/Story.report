import { cookies } from 'next/headers';
import fs from 'fs';

import SiteFooter from '../../components/SiteFooter';
import Wrapped from '../../components/Wrapped';
import { getRunId } from '../../lib/runs';
import { storage } from '../../lib/storage';
import { defaultWrappedYear, resolveYear, yearOptions } from '../../lib/wrapped';
import { statsRangeForYear } from '../../lib/stats-period';

export const dynamic = 'force-dynamic';

// The deck's own artwork is already on disk, so the form can preset the accent
// from it. Paths are stored as "assets/<file>"; the route serves them by name.
function wrappedPresetImages(runId, year) {
  if (!runId) return null;
  try {
    const report = JSON.parse(
      fs.readFileSync(storage.wrappedReportPath(runId, year), 'utf-8')
    );
    const first = (list) =>
      Array.isArray(list) && typeof list[0]?.imagePath === 'string' ? list[0].imagePath : null;
    const images = {
      artist: first(report.topArtistsImages),
      album: first(report.albumCovers),
      track: first(report.trackCovers),
    };
    return Object.values(images).some(Boolean) ? images : null;
  } catch {
    return null;
  }
}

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
  const presetImages = wrappedPresetImages(runId, year);

  return (
    <main style={{ minHeight: '100vh' }}>
      <Wrapped
        initialYear={year}
        years={yearOptions(currentYear)}
        slides={slides}
        statsHref={statsRange ? `/stats?from=${statsRange.from}&to=${statsRange.to}` : null}
        presetImages={presetImages}
      />
      <SiteFooter />
    </main>
  );
}
