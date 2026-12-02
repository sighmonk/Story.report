import Link from 'next/link';
import { cookies } from 'next/headers';

import SiteFooter from '../../components/SiteFooter';
import StatsPeriodPicker from '../../components/StatsPeriodPicker';
import { getRunId } from '../../lib/runs.js';
import { buildStatsView, formatListeningTime, formatPercent } from '../../lib/stats.js';
import { resolveStatsPeriod, yearOptions } from '../../lib/stats-period.js';
import { storage } from '../../lib/storage.js';
import styles from './stats.module.css';

// The page reads a per-browser run directory, so it must never be prerendered.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Story.report — listening statistics',
  description:
    'Charts for the report generated in this browser: plays per day, hour and weekday distribution, tags and the top artists, albums and tracks.',
};

const numberFormatter = new Intl.NumberFormat('en-GB');
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

async function loadCachedReport(runId) {
  if (!runId) return null;
  const result = await storage.readReportJson(runId);
  return result.report || null;
}

function formatGeneratedAt(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dateFormatter.format(date);
}

function BarChart({ rows }) {
  const peak = rows.reduce((max, row) => Math.max(max, row.count), 0);

  return (
    <ul className={styles.bars}>
      {rows.map((row) => (
        <li key={row.label} className={styles.barRow}>
          <span className={styles.barLabel}>{row.label}</span>
          <span className={styles.barTrack}>
            <span
              className={styles.barFill}
              style={{ width: `${peak ? Math.round((row.count / peak) * 100) : 0}%` }}
            />
          </span>
          <span className={styles.barValue}>{row.count}</span>
        </li>
      ))}
    </ul>
  );
}

function TopTable({ id, title, rows }) {
  return (
    <section className={styles.card} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className={styles.cardTitle}>
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className={styles.cardNote}>No plays in this range.</p>
      ) : (
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>{title}</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.rankCell}>
                #
              </th>
              <th scope="col">Title</th>
              <th scope="col" className={styles.numberCell}>
                Plays
              </th>
              <th scope="col" className={styles.numberCell}>
                Share
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td className={styles.rankCell}>{row.rank}</td>
                <td className={styles.nameCell}>
                  <span className={styles.itemName}>{row.name}</span>
                  {row.artist ? <span className={styles.itemMeta}>{row.artist}</span> : null}
                </td>
                <td className={styles.numberCell}>{numberFormatter.format(row.playcount)}</td>
                <td className={styles.numberCell}>{formatPercent(row.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Header({ slug, rangeLabel, generatedAt, hasReport = false }) {
  return (
    <header className={styles.header}>
      <Link href="/app" className={styles.backLink}>
        ← Back to the generator
      </Link>
      <h1 className={styles.title}>{slug ? `${slug}'s month in music` : 'Your month in music'}</h1>
      <p className={styles.meta}>
        <span>{rangeLabel || 'Listening statistics'}</span>
        <span className={styles.metaDot} aria-hidden="true">
          ·
        </span>
        <span>
          {generatedAt
            ? `Report generated ${generatedAt}`
            : hasReport
              ? 'Report cached in this browser'
              : 'No cached report yet'}
        </span>
      </p>
    </header>
  );
}

function PeriodNotice({ notice, range, cachedRange }) {
  const label =
    range.from === range.to
      ? range.from
      : `${dateFormatter.format(new Date(`${range.from}T00:00:00`))} – ${dateFormatter.format(
          new Date(`${range.to}T00:00:00`)
        )}`;

  if (notice === 'missing') {
    return (
      <section className={styles.empty}>
        <h2 className={styles.emptyTitle}>{label} is not cached in this browser</h2>
        <p className={styles.emptyText}>
          The charts on this page are computed from the report already generated in this browser
          {cachedRange
            ? ` (${dateFormatter.format(new Date(`${cachedRange.from}T00:00:00`))} – ${dateFormatter.format(
                new Date(`${cachedRange.to}T00:00:00`)
              )})`
            : ''}
          . Fetching another period is the next step of the analytics work; for now generate that
          period and the view switches to its charts.
        </p>
        <Link href="/app" className={styles.cta}>
          Generate this period
        </Link>
      </section>
    );
  }

  return (
    <section className={styles.empty}>
      <h2 className={styles.emptyTitle}>No report in this browser yet</h2>
      <p className={styles.emptyText}>
        Statistics are built from the report cached for this browser, so nothing is fetched from
        ListenBrainz or Last.fm here. Generate a report first and the charts appear for the same
        month.
      </p>
      <Link href="/app" className={styles.cta}>
        Open the generator
      </Link>
    </section>
  );
}

export default async function StatisticsPage({ searchParams }) {
  const params = (await searchParams) || {};
  const cookieStore = await cookies();
  const runId = getRunId({ cookies: cookieStore });
  const report = await loadCachedReport(runId);
  const stats = buildStatsView(report);

  const cachedRange = stats.hasData ? { from: stats.range.from, to: stats.range.to } : null;
  const period = resolveStatsPeriod({ searchParams: params, cachedRange });
  const years = yearOptions(new Date(), 5);

  const rangeLabel = period.usesCached
    ? stats.range.label || `${stats.range.from} - ${stats.range.to}`
    : period.requested
      ? `${period.effective.from} - ${period.effective.to}`
      : null;

  return (
    <main className={styles.shell}>
      <Header
        generatedAt={period.usesCached ? formatGeneratedAt(stats.generatedAt) : null}
        rangeLabel={rangeLabel}
        slug={period.usesCached ? stats.username : ''}
        hasReport={Boolean(cachedRange)}
      />

      <StatsPeriodPicker
        selectedRange={period.effective}
        cachedRange={cachedRange}
        yearChoices={years}
      />

      {!period.usesCached ? (
        <>
          <PeriodNotice
            notice={period.notice || 'no-report'}
            range={period.effective}
            cachedRange={cachedRange}
          />
          <SiteFooter compact />
        </>
      ) : (
        <StatisticsBody stats={stats} />
      )}
    </main>
  );
}

function StatisticsBody({ stats }) {
  const { totals } = stats;
  const listening = totals.listeningTime;
  const weekStart = stats.perDay.length ? (stats.perDay[0].weekday + 6) % 7 : 0;
  const playedDays = stats.perDay.filter((day) => day.count > 0);
  const heatmapLabel = stats.range.busiestDay
    ? `Calendar heatmap of plays per day. Busiest day ${stats.range.busiestDay.date} with ${numberFormatter.format(stats.range.busiestDay.count)} plays.`
    : 'Calendar heatmap of plays per day.';

  return (
    <>
      <section className={styles.cards} aria-label="Summary">
        <div className={styles.card}>
          <p className={styles.cardLabel}>Scrobbles</p>
          <p className={styles.cardValue}>{numberFormatter.format(totals.scrobbles)}</p>
          <p className={styles.cardNote}>
            {stats.range.activeDays} active {stats.range.activeDays === 1 ? 'day' : 'days'} of{' '}
            {stats.range.days}
          </p>
        </div>
        <div className={styles.card}>
          <p className={styles.cardLabel}>Artists</p>
          <p className={styles.cardValue}>{numberFormatter.format(totals.artists)}</p>
          <p className={styles.cardNote}>unique in this range</p>
        </div>
        <div className={styles.card}>
          <p className={styles.cardLabel}>Albums</p>
          <p className={styles.cardValue}>{numberFormatter.format(totals.albums)}</p>
          <p className={styles.cardNote}>unique releases</p>
        </div>
        <div className={styles.card}>
          <p className={styles.cardLabel}>Tracks</p>
          <p className={styles.cardValue}>{numberFormatter.format(totals.tracks)}</p>
          <p className={styles.cardNote}>unique recordings</p>
        </div>
        <div className={styles.card}>
          <p className={styles.cardLabel}>Listening time</p>
          <p className={styles.cardValue}>{formatListeningTime(listening.totalMs)}</p>
          <p className={styles.cardNote}>
            {listening.unknownListens === 0
              ? 'from reported track durations'
              : `${formatPercent(listening.estimatedShare)} estimated at 3.5 min per track`}
          </p>
        </div>
        <div className={styles.card}>
          <p className={styles.cardLabel}>Daily average</p>
          <p className={styles.cardValue}>
            {numberFormatter.format(Math.round(stats.range.averagePerDay * 10) / 10)}
          </p>
          <p className={styles.cardNote}>plays per calendar day</p>
        </div>
      </section>

      {stats.sparse ? (
        <p className={styles.notice}>
          Only {numberFormatter.format(totals.scrobbles)} plays in this range — the distributions
          below are shown for completeness, but a month this quiet says little about your listening.
        </p>
      ) : null}

      <div className={styles.charts}>
        <figure className={`${styles.card} ${styles.heatmapCard}`}>
          <figcaption className={styles.figureCaption}>
            <span className={styles.cardTitle}>Plays per day</span>
            <span className={styles.cardNote}>
              {stats.range.busiestDay
                ? `Busiest day ${stats.range.busiestDay.date} with ${numberFormatter.format(stats.range.busiestDay.count)} plays`
                : 'Every day in the range was silent'}
            </span>
          </figcaption>
          <div className={styles.heatmap} role="img" aria-label={heatmapLabel}>
            <div className={styles.heatmapWeekdays} aria-hidden="true">
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => (
                <span key={`${day}-${index}`}>{day}</span>
              ))}
            </div>
            <div className={styles.heatmapGrid} aria-hidden="true">
              {Array.from({ length: weekStart }, (_, index) => (
                <span key={`offset-${index}`} className={styles.heatCellEmpty} />
              ))}
              {stats.perDay.map((day) => (
                <span
                  key={day.date}
                  className={`${styles.heatCell} ${styles[`heat${day.level}`]}`}
                  title={`${day.date}: ${numberFormatter.format(day.count)} plays`}
                />
              ))}
            </div>
          </div>
          <div className={styles.legend} aria-hidden="true">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <span key={level} className={`${styles.heatCell} ${styles[`heat${level}`]}`} />
            ))}
            <span>More</span>
          </div>
          <details className={styles.details}>
            <summary className={styles.summary}>Day by day</summary>
            <ul className={styles.dayList}>
              {playedDays.map((day) => (
                <li key={day.date}>
                  <span>{day.date}</span>
                  <span>{numberFormatter.format(day.count)} plays</span>
                </li>
              ))}
            </ul>
          </details>
        </figure>

        <figure className={styles.card}>
          <figcaption className={styles.figureCaption}>
            <span className={styles.cardTitle}>Hour of day</span>
            <span className={styles.cardNote}>when the plays started, local time</span>
          </figcaption>
          <BarChart rows={stats.hours.map((hour) => ({ label: hour.label, count: hour.count }))} />
        </figure>

        <figure className={styles.card}>
          <figcaption className={styles.figureCaption}>
            <span className={styles.cardTitle}>Day of week</span>
            <span className={styles.cardNote}>Monday first, local time</span>
          </figcaption>
          <BarChart rows={stats.weekdays.map((day) => ({ label: day.short, count: day.count }))} />
        </figure>
      </div>

      <figure className={`${styles.card} ${styles.cloudCard}`}>
        <figcaption className={styles.figureCaption}>
          <span className={styles.cardTitle}>Genres and tags</span>
          <span className={styles.cardNote}>
            weighted by the playcount of the artists they describe
          </span>
        </figcaption>
        {stats.tags.length === 0 ? (
          <p className={styles.cardNote}>No tags were available for this month.</p>
        ) : (
          <ul className={styles.cloud}>
            {stats.tags.map((tag) => (
              <li
                key={tag.name}
                className={styles.tag}
                style={{ fontSize: `${(0.95 + tag.weight * 1.15).toFixed(2)}rem` }}
                title={`${tag.name}: ${numberFormatter.format(tag.count)} plays`}
              >
                {tag.name}
                <span className={styles.tagCount}>{numberFormatter.format(tag.count)}</span>
              </li>
            ))}
          </ul>
        )}
      </figure>

      <div className={styles.tables}>
        <TopTable id="top-artists" title="Top artists" rows={stats.topArtists} />
        <TopTable id="top-albums" title="Top albums" rows={stats.topAlbums} />
        <TopTable id="top-tracks" title="Top tracks" rows={stats.topTracks} />
      </div>

      <footer className={styles.footer}>
        <p>
          Every number comes from the report cached in this browser; the statistics page never asks
          ListenBrainz or Last.fm again.{' '}
          <Link href="/app" className={styles.footerLink}>
            Back to the generator
          </Link>
        </p>
      </footer>

      <SiteFooter compact />
    </>
  );
}
