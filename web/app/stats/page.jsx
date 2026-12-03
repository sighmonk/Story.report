import Link from 'next/link';
import { cookies } from 'next/headers';

import SiteFooter from '../../components/SiteFooter';
import StatsAccountForm from '../../components/StatsAccountForm';
import StatsExport from '../../components/StatsExport';
import StatsPeriodPicker from '../../components/StatsPeriodPicker';
import { getRunId } from '../../lib/runs.js';
import { entityLinks, profileUrl, tagUrl } from '../../lib/music-links.js';
import {
  buildShareSegments,
  buildStatsView,
  buildTreemap,
  formatListeningTime,
  formatPercent,
} from '../../lib/stats.js';
import {
  defaultRange,
  resolveRequestedRange,
  resolveStatsPeriod,
  yearOptions,
} from '../../lib/stats-period.js';
import { storage } from '../../lib/storage.js';
import styles from './stats.module.css';

// The page reads per-browser artifacts and can fetch a period, so it must never
// be prerendered.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Story.report — listening statistics',
  description:
    'A standalone statistics view for a month, a year or a custom range: plays per day, hour and weekday, genres, top artists, albums and tracks, comparisons and CSV/SVG exports.',
};

const numberFormatter = new Intl.NumberFormat('en-GB');
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

function formatDate(value) {
  if (!value) return '';
  return dateFormatter.format(new Date(`${value}T00:00:00`));
}

function formatGeneratedAt(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dateFormatter.format(date);
}

function formatRangeLabel(range) {
  if (!range?.from || !range?.to) return '';
  return range.from === range.to
    ? formatDate(range.from)
    : `${formatDate(range.from)} – ${formatDate(range.to)}`;
}

function sourceLabel(source) {
  return source === 'lastfm' ? 'Last.fm' : 'ListenBrainz';
}

async function loadCachedReport(runId) {
  if (!runId) return null;
  const result = await storage.readReportJson(runId);
  return result.report || null;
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

function CumulativeChart({ points }) {
  if (!points?.length) return null;
  const width = 720;
  const height = 220;
  const padding = 28;
  const max = Math.max(1, ...points.map((point) => point.cumulative));
  const coordinates = points.map((point, index) => {
    const x = padding + ((width - padding * 2) * index) / Math.max(1, points.length - 1);
    const y = height - padding - (point.cumulative / max) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      className={styles.cumulative}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Cumulative plays from ${points[0].date} to ${points[points.length - 1].date}, ending at ${numberFormatter.format(points[points.length - 1].cumulative)} plays.`}
    >
      <line
        x1={padding}
        y1={height - padding}
        x2={width - padding}
        y2={height - padding}
        stroke="rgba(255,255,255,0.16)"
      />
      <polyline points={coordinates.join(' ')} fill="none" stroke="#e8d5a3" strokeWidth="3" />
      <text x={padding} y={height - 6} fontSize="11" fill="#8a8a8a">
        {points[0].date}
      </text>
      <text x={width - padding} y={height - 6} fontSize="11" fill="#8a8a8a" textAnchor="end">
        {points[points.length - 1].date}
      </text>
      <text x={width - padding} y="18" fontSize="12" fill="#bdb7ab" textAnchor="end">
        {numberFormatter.format(points[points.length - 1].cumulative)} plays
      </text>
    </svg>
  );
}

function HourWeekdayMatrix({ matrix }) {
  if (!matrix?.cells?.length) return null;
  const peak = matrix.cells.reduce(
    (best, cell) => (cell.count > best.count ? cell : best),
    matrix.cells[0]
  );
  const peakRow = matrix.rows.find((row) => row.weekday === peak.weekday);

  return (
    <figure className={styles.card}>
      <figcaption className={styles.figureCaption}>
        <span className={styles.cardTitle}>Hour by weekday</span>
        <span className={styles.cardNote}>
          {peak.count
            ? `Peak: ${String(peak.hour).padStart(2, '0')}:00 on ${peakRow?.label || 'a weekday'} with ${numberFormatter.format(peak.count)} plays`
            : 'No plays in this range'}
        </span>
      </figcaption>
      <div className={styles.matrixWrap} role="img" aria-label={`Hour by weekday heatmap. ${peak.count ? `Peak ${String(peak.hour).padStart(2, '0')}:00 on ${peakRow?.label}.` : 'No plays.'}`}>
        <div className={styles.matrix} aria-hidden="true">
          <span />
          {Array.from({ length: 24 }, (_, hour) => (
            <span key={`h-${hour}`} className={styles.matrixHour}>
              {hour % 6 === 0 ? String(hour).padStart(2, '0') : ''}
            </span>
          ))}
          {matrix.rows.map((row) => (
            <span key={row.weekday} className={styles.matrixContents}>
              <span className={styles.matrixDay}>{row.short}</span>
              {matrix.cells
                .filter((cell) => cell.weekday === row.weekday)
                .map((cell) => (
                  <span
                    key={cell.hour}
                    className={styles.matrixCell}
                    style={{
                      background: cell.level
                        ? `rgba(232,213,163,${0.14 + cell.level * 0.18})`
                        : 'rgba(255,255,255,0.05)',
                    }}
                  />
                ))}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

function GenreBars({ tags }) {
  if (!tags?.length) return null;
  const peak = Math.max(1, ...tags.map((tag) => tag.count));
  return (
    <figure className={styles.card}>
      <figcaption className={styles.figureCaption}>
        <span className={styles.cardTitle}>Genres</span>
        <span className={styles.cardNote}>weighted by the playcount of the artists they describe</span>
      </figcaption>
      <ul className={styles.genreBars}>
        {tags.slice(0, 8).map((tag) => (
          <li key={tag.name} className={styles.genreRow}>
            <a
              className={`${styles.genreName} ${styles.tagLink}`}
              href={tagUrl(tag.name)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${tag.name} on MusicBrainz`}
            >
              {tag.name}
            </a>
            <span className={styles.genreTrack}>
              <span
                className={styles.genreFill}
                style={{ width: `${Math.round((tag.count / peak) * 100)}%` }}
              />
            </span>
            <span className={styles.genreCount}>{numberFormatter.format(tag.count)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

const SHARE_COLORS = ['#e8d5a3', '#c9b184', '#a88e66', '#826b4b', '#5c4a33'];
const OTHER_COLOR = 'rgba(255, 255, 255, 0.18)';

function DonutChart({ rows, total, title, note, otherLabel }) {
  const { segments, other } = buildShareSegments(rows, total, { limit: 5, otherLabel });
  if (!segments.length) return null;
  const slices = other ? [...segments, other] : segments;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <figure className={`${styles.card} ${styles.donutCard}`}>
      <figcaption className={styles.figureCaption}>
        <span className={styles.cardTitle}>{title}</span>
        <span className={styles.cardNote}>{note}</span>
      </figcaption>
      <div className={styles.donutWrap}>
        <svg
          className={styles.donut}
          viewBox="0 0 100 100"
          role="img"
          aria-label={`${title}: ${slices
            .map((slice) => `${slice.label} ${formatPercent(slice.share)}`)
            .join(', ')}.`}
        >
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="rgba(255, 255, 255, 0.07)"
            strokeWidth="12"
          />
          {slices.map((slice, index) => {
            const length = slice.share * circumference;
            const circle = (
              <circle
                key={`${slice.key}-${index}`}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={index < SHARE_COLORS.length ? SHARE_COLORS[index] : OTHER_COLOR}
                strokeWidth="12"
                strokeDasharray={`${Math.max(0, length - 1)} ${circumference - Math.max(0, length - 1)}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              />
            );
            offset += length;
            return circle;
          })}
        </svg>
        <ul className={styles.donutLegend}>
          {slices.map((slice, index) => (
            <li key={slice.key}>
              <span
                className={styles.legendSwatch}
                style={{
                  background: index < SHARE_COLORS.length ? SHARE_COLORS[index] : OTHER_COLOR,
                }}
                aria-hidden="true"
              />
              <span className={styles.legendName}>{slice.label}</span>
              <span className={styles.legendValue}>{formatPercent(slice.share)}</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

function TreemapChart({ rows, title, note, limit = 8 }) {
  const { items } = buildTreemap(rows, { limit });
  if (!items.length) return null;

  return (
    <figure className={`${styles.card} ${styles.treemapCard}`}>
      <figcaption className={styles.figureCaption}>
        <span className={styles.cardTitle}>{title}</span>
        <span className={styles.cardNote}>{note}</span>
      </figcaption>
      <div
        className={styles.treemap}
        role="img"
        aria-label={`${title}: ${items
          .map((item) => `${item.label} ${formatPercent(item.share)}`)
          .join(', ')}.`}
      >
        {items.map((item, index) => (
          <span
            key={`${item.key}-${index}`}
            className={`${styles.treemapCell}${item.artwork ? ` ${styles.treemapCellArtwork}` : ''}`}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              width: `${item.w}%`,
              height: `${item.h}%`,
              background: SHARE_COLORS[index % SHARE_COLORS.length],
              ...(item.artwork
                ? {
                    backgroundImage: `linear-gradient(180deg, rgba(0, 0, 0, 0.15), rgba(0, 0, 0, 0.78)), url("${item.artwork}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : {}),
            }}
          >
            <span className={styles.treemapLabel}>{item.label}</span>
            <span className={styles.treemapValue}>{formatPercent(item.share)}</span>
          </span>
        ))}
      </div>
      <details className={styles.details}>
        <summary className={styles.summary}>Share values</summary>
        <ul className={styles.dayList}>
          {items.map((item) => (
            <li key={item.key}>
              <span>{item.label}</span>
              <span>
                {numberFormatter.format(item.value)} plays · {formatPercent(item.share)}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </figure>
  );
}

function ActiveDaysWaffle({ activeDays, days }) {
  if (!days) return null;
  const filled = Math.min(100, Math.max(0, Math.round((activeDays / days) * 100)));

  return (
    <figure className={styles.card}>
      <figcaption className={styles.figureCaption}>
        <span className={styles.cardTitle}>Active days</span>
        <span className={styles.cardNote}>
          {numberFormatter.format(activeDays)} of {numberFormatter.format(days)} days had a play
        </span>
      </figcaption>
      <div
        className={styles.waffle}
        role="img"
        aria-label={`${activeDays} of ${days} days had at least one play.`}
      >
        {Array.from({ length: 100 }, (_, index) => (
          <span
            key={index}
            className={`${styles.waffleCell} ${index < filled ? styles.waffleOn : ''}`}
          />
        ))}
      </div>
      <p className={styles.cardNote}>Each square is 1% of the selected range.</p>
    </figure>
  );
}

function ComparisonDumbbell({ comparison }) {
  if (!comparison?.available) return null;
  const format = (metric, value) =>
    metric.key === 'listening' ? formatListeningTime(value) : numberFormatter.format(value);

  return (
    <div
      className={styles.dumbbell}
      role="img"
      aria-label={`Previous versus current: ${comparison.metrics
        .map((metric) => `${metric.label} ${format(metric, metric.previous)} to ${format(metric, metric.current)}`)
        .join(', ')}.`}
    >
      {comparison.metrics.map((metric) => {
        const max = Math.max(metric.current, metric.previous, 1);
        const previous = (metric.previous / max) * 100;
        const current = (metric.current / max) * 100;
        const left = Math.min(previous, current);
        const width = Math.abs(current - previous);
        return (
          <div key={metric.key} className={styles.dumbbellRow}>
            <span className={styles.dumbbellLabel}>{metric.label}</span>
            <span className={styles.dumbbellTrack}>
              <span
                className={styles.dumbbellLine}
                style={{ left: `${left}%`, width: `${Math.max(width, 0.6)}%` }}
              />
              <span
                className={`${styles.dumbbellDot} ${styles.dumbbellPrevious}`}
                style={{ left: `${previous}%` }}
              />
              <span
                className={`${styles.dumbbellDot} ${styles.dumbbellCurrent}`}
                style={{ left: `${current}%` }}
              />
            </span>
            <span className={styles.dumbbellValue}>
              {format(metric, metric.previous)} → {format(metric, metric.current)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function TopTable({ id, title, rows, emptyNote, kind }) {
  const peak = rows.reduce((max, row) => Math.max(max, row.playcount), 0);
  return (
    <section className={styles.card} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className={styles.cardTitle}>
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className={styles.cardNote}>{emptyNote || 'No plays in this range.'}</p>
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
            {rows.map((row) => {
              const links = entityLinks(kind, row);
              return (
                <tr key={row.key}>
                  <td className={styles.rankCell}>{row.rank}</td>
                  <td className={styles.nameCell}>
                    <span className={styles.itemWithArt}>
                      {row.artworkUrl ? (
                        <img
                          className={styles.artwork}
                          src={row.artworkUrl}
                          alt=""
                          width="40"
                          height="40"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className={styles.artworkFallback} aria-hidden="true">
                          {String(row.name || '?').slice(0, 1)}
                        </span>
                      )}
                      <span className={styles.itemText}>
                        <span className={styles.itemName}>{row.name}</span>
                        {row.artist ? <span className={styles.itemMeta}>{row.artist}</span> : null}
                        {links.length > 0 ? (
                          <span className={styles.itemLinks}>
                            {links.map((link) => (
                              <a
                                key={link.service}
                                className={styles.itemLink}
                                href={link.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={link.title}
                                title={link.title}
                              >
                                {link.label}
                              </a>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </td>
                  <td className={styles.numberCell}>
                    <span className={styles.sparkTrack} aria-hidden="true">
                      <span
                        className={styles.sparkFill}
                        style={{ width: `${peak ? Math.round((row.playcount / peak) * 100) : 0}%` }}
                      />
                    </span>
                    <span>{numberFormatter.format(row.playcount)}</span>
                  </td>
                  <td className={styles.numberCell}>{formatPercent(row.share)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Header({ slug, rangeLabel, generatedAt, source, hasReport = false }) {
  const profileHref = profileUrl(source, slug);
  return (
    <header className={styles.header}>
      <Link href="/app" className={styles.backLink}>
        ← Back to the generator
      </Link>
      <h1 className={styles.title}>{slug ? `${slug}'s listening statistics` : 'Your listening statistics'}</h1>
      <p className={styles.meta}>
        <span>{rangeLabel || 'Listening statistics'}</span>
        <span className={styles.metaDot} aria-hidden="true">
          ·
        </span>
        <span>
          {generatedAt
            ? `Computed ${generatedAt}`
            : hasReport
              ? 'Cached in this browser'
              : 'No cached data yet'}
        </span>
        {source ? (
          <>
            <span className={styles.metaDot} aria-hidden="true">
              ·
            </span>
            {profileHref ? (
              <a
                className={styles.metaLink}
                href={profileHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${slug} on ${sourceLabel(source)}`}
              >
                {sourceLabel(source)}
              </a>
            ) : (
              <span>{sourceLabel(source)}</span>
            )}
          </>
        ) : null}
      </p>
    </header>
  );
}

function FetchNotice({ notice, range, cachedRange, meta }) {
  const label = formatRangeLabel(range);
  const cached = cachedRange
    ? ` The monthly report cached in this browser covers ${formatRangeLabel(cachedRange)}.`
    : '';

  return (
    <section className={styles.empty}>
      <h2 className={styles.emptyTitle}>
        {notice === 'missing' ? `${label} is not cached in this browser` : 'No statistics in this browser yet'}
      </h2>
      <p className={styles.emptyText}>
        {notice === 'missing'
          ? `Fetching it now uses your own account and runs on this server.${cached}`
          : 'Type your account below to fetch a period. Nothing is fetched until you ask.'}
      </p>
      <StatsAccountForm
        range={range}
        initialSource={meta?.source}
        initialUsername={meta?.username}
      />
    </section>
  );
}

function ComparisonSection({ comparison }) {
  if (!comparison) return null;
  return (
    <section className={styles.card} aria-labelledby="comparison-heading">
      <h2 id="comparison-heading" className={styles.cardTitle}>
        Compared with {comparison.label}
      </h2>
      {comparison.available ? (
        <>
          <ComparisonDumbbell comparison={comparison} />
          <div className={styles.comparisonGrid}>
            {comparison.metrics.map((metric) => {
              const current =
                metric.key === 'listening'
                  ? formatListeningTime(metric.current)
                  : numberFormatter.format(metric.current);
              const previous =
                metric.key === 'listening'
                  ? formatListeningTime(metric.previous)
                  : numberFormatter.format(metric.previous);
              const delta =
                metric.key === 'listening'
                  ? formatListeningTime(Math.abs(metric.delta))
                  : numberFormatter.format(Math.abs(metric.delta));
              const tone =
                metric.delta > 0 ? styles.deltaUp : metric.delta < 0 ? styles.deltaDown : '';
              return (
                <div key={metric.key} className={styles.comparisonCard}>
                  <p className={styles.cardLabel}>{metric.label}</p>
                  <p className={styles.comparisonValue}>{current}</p>
                  <p className={`${styles.cardNote} ${tone}`}>
                    {metric.percent === null
                      ? `no previous data (${previous})`
                      : `${metric.delta >= 0 ? '+' : '−'}${delta} (${metric.percent >= 0 ? '+' : ''}${Math.round(metric.percent * 100)}%) vs ${previous}`}
                  </p>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <p className={styles.cardNote}>
          The previous period could not be fetched, so no comparison is shown.
        </p>
      )}
    </section>
  );
}

function YearSection({ year, genreEvolution, newArtists, busiestWeek }) {
  if (!year) return null;
  const months = year.monthly || year.months || [];
  const peak = Math.max(1, ...months.map((month) => month.count));
  const genrePeak = Math.max(
    1,
    ...(genreEvolution?.months || []).flatMap((month) => month.values.map((value) => value.count))
  );

  return (
    <>
      <section className={styles.card} aria-labelledby="year-trend-heading">
        <h2 id="year-trend-heading" className={styles.cardTitle}>
          Month by month
        </h2>
        <div
          className={styles.yearTrend}
          role="img"
          aria-label={`Plays per month in ${year.year}: ${months.map((month) => `${month.label} ${numberFormatter.format(month.count)}`).join(', ')}.`}
        >
          {months.map((month) => (
            <div key={month.key || month.month} className={styles.yearMonth}>
              <span className={styles.yearBarTrack}>
                <span
                  className={styles.yearBar}
                  style={{ height: `${month.count ? Math.max(4, Math.round((month.count / peak) * 100)) : 2}%` }}
                />
              </span>
              <span className={styles.yearMonthLabel}>{month.label}</span>
              <span className={styles.yearMonthCount}>{numberFormatter.format(month.count)}</span>
            </div>
          ))}
        </div>
        <details className={styles.details}>
          <summary className={styles.summary}>Month values</summary>
          <ul className={styles.dayList}>
            {months.map((month) => (
              <li key={month.key || month.month}>
                <span>{month.label}</span>
                <span>
                  {numberFormatter.format(month.count)} plays · {formatListeningTime(month.listeningMs)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className={styles.card} aria-labelledby="year-records-heading">
        <h2 id="year-records-heading" className={styles.cardTitle}>
          The year in records
        </h2>
        <div className={styles.comparisonGrid}>
          <div className={styles.comparisonCard}>
            <p className={styles.cardLabel}>Busiest day</p>
            <p className={styles.comparisonValue}>
              {year.busiestDay ? numberFormatter.format(year.busiestDay.plays) : '—'}
            </p>
            <p className={styles.cardNote}>{year.busiestDay?.label || 'no plays'}</p>
          </div>
          <div className={styles.comparisonCard}>
            <p className={styles.cardLabel}>Longest streak</p>
            <p className={styles.comparisonValue}>{year.streak?.days || 0} days</p>
            <p className={styles.cardNote}>
              {year.streak?.from ? `${year.streak.from} → ${year.streak.to}` : 'no streak'}
            </p>
          </div>
          <div className={styles.comparisonCard}>
            <p className={styles.cardLabel}>Busiest week</p>
            <p className={styles.comparisonValue}>{busiestWeek ? numberFormatter.format(busiestWeek.plays) : '—'}</p>
            <p className={styles.cardNote}>{busiestWeek?.key || 'no plays'}</p>
          </div>
          <div className={styles.comparisonCard}>
            <p className={styles.cardLabel}>Top 5 artists</p>
            <p className={styles.comparisonValue}>{formatPercent(year.concentration || 0)}</p>
            <p className={styles.cardNote}>of all plays in the year</p>
          </div>
          <div className={styles.comparisonCard}>
            <p className={styles.cardLabel}>Peak hour</p>
            <p className={styles.comparisonValue}>{String(year.hour?.hour ?? 0).padStart(2, '0')}:00</p>
            <p className={styles.cardNote}>{year.weekday?.label || '—'}</p>
          </div>
          <div className={styles.comparisonCard}>
            <p className={styles.cardLabel}>Listening time</p>
            <p className={styles.comparisonValue}>{formatListeningTime(year.listeningMs)}</p>
            <p className={styles.cardNote}>{numberFormatter.format(year.activeDays)} active days</p>
          </div>
        </div>
      </section>

      {genreEvolution ? (
        <section className={styles.card} aria-labelledby="genre-evolution-heading">
          <h2 id="genre-evolution-heading" className={styles.cardTitle}>
            Genre evolution
          </h2>
          <div className={styles.evolutionWrap}>
            <table className={styles.evolutionTable}>
              <caption className={styles.visuallyHidden}>
                Plays per genre and month in {year.year}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Genre</th>
                  {genreEvolution.months.map((month) => (
                    <th key={month.key} scope="col">
                      {month.label.split(' ')[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {genreEvolution.tags.map((tag) => (
                  <tr key={tag}>
                    <th scope="row">{tag}</th>
                    {genreEvolution.months.map((month) => {
                      const value = month.values.find((entry) => entry.name === tag)?.count || 0;
                      return (
                        <td
                          key={`${tag}-${month.key}`}
                          style={{
                            background: value
                              ? `rgba(232,213,163,${0.12 + (value / genrePeak) * 0.55})`
                              : 'transparent',
                          }}
                        >
                          {value || ''}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {newArtists?.length ? (
        <section className={styles.card} aria-labelledby="new-artists-heading">
          <h2 id="new-artists-heading" className={styles.cardTitle}>
            New this year
          </h2>
          <p className={styles.cardNote}>Artists in this range that do not appear in the previous one.</p>
          <ul className={styles.newArtists}>
            {newArtists.map((artist) => (
              <li key={artist.key}>
                <span>{artist.name}</span>
                <span>{numberFormatter.format(artist.playcount)} plays</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

export default async function StatisticsPage({ searchParams }) {
  const params = (await searchParams) || {};
  const cookieStore = await cookies();
  const runId = getRunId({ cookies: cookieStore });
  const meta = runId ? storage.readRunMeta(runId) : null;
  const report = await loadCachedReport(runId);
  const reportStats = buildStatsView(report);
  const reportRange = reportStats.hasData
    ? { from: reportStats.range.from, to: reportStats.range.to }
    : null;

  const requested = resolveRequestedRange(params);
  const candidate = requested || reportRange || defaultRange(new Date());
  const statsEntry = runId ? storage.readStats(runId, candidate.from, candidate.to) : null;
  const statsRange = statsEntry ? { from: statsEntry.from, to: statsEntry.to } : null;

  // Keep the last fetched range in view even when the URL asks for another one,
  // so the picker can mark it and the notice can explain what is already cached.
  const metaRange =
    meta?.statsFrom && meta?.statsTo ? { from: meta.statsFrom, to: meta.statsTo } : null;
  const metaEntry =
    metaRange && runId ? storage.readStats(runId, metaRange.from, metaRange.to) : null;
  const cachedStatsRange = statsRange || (metaEntry ? metaRange : null);

  const period = resolveStatsPeriod({
    searchParams: params,
    cachedRange: reportRange,
    cachedStatsRange,
  });
  const years = yearOptions(new Date(), 5);

  const stats = statsEntry?.stats || reportStats;
  const usingFetched = Boolean(statsEntry);
  const rangeLabel = usingFetched
    ? stats.range.label || formatRangeLabel(period.effective)
    : period.usesCached
      ? stats.range.label || formatRangeLabel(period.effective)
      : formatRangeLabel(period.effective);

  return (
    <main className={styles.shell}>
      <Header
        generatedAt={period.usesCached ? formatGeneratedAt(stats.generatedAt) : null}
        rangeLabel={rangeLabel}
        slug={period.usesCached ? stats.username : ''}
        source={period.usesCached ? stats.source : ''}
        hasReport={Boolean(reportRange || statsRange)}
      />

      <StatsPeriodPicker
        selectedRange={period.effective}
        cachedRange={statsEntry ? statsRange : reportRange || cachedStatsRange}
        yearChoices={years}
      />

      {!period.usesCached ? (
        <>
          <FetchNotice
            notice={period.notice || 'no-report'}
            range={period.effective}
            cachedRange={reportRange}
            meta={meta}
          />
          <SiteFooter compact />
        </>
      ) : (
        <>
          <StatsExport range={{ from: stats.range.from, to: stats.range.to }} />
          <StatisticsBody
            stats={stats}
            year={statsEntry?.year || null}
            comparison={statsEntry?.comparison || null}
            genreEvolution={statsEntry?.genreEvolution || null}
            newArtists={statsEntry?.newArtists || []}
            truncated={statsEntry?.truncated === true}
          />
        </>
      )}
    </main>
  );
}

function StatisticsBody({ stats, year, comparison, genreEvolution, newArtists, truncated }) {
  const { totals } = stats;
  const listening = totals.listeningTime;
  const weekStart = stats.perDay.length ? (stats.perDay[0].weekday + 6) % 7 : 0;
  const playedDays = stats.perDay.filter((day) => day.count > 0);
  const heatmapLabel = stats.range.busiestDay
    ? `Calendar heatmap of plays per day. Busiest day ${stats.range.busiestDay.date} with ${numberFormatter.format(stats.range.busiestDay.count)} plays.`
    : 'Calendar heatmap of plays per day.';
  const isYear = Boolean(year);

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
        <div className={styles.card}>
          <p className={styles.cardLabel}>Top 5 artists</p>
          <p className={styles.cardValue}>{formatPercent(totals.concentration || 0)}</p>
          <p className={styles.cardNote}>of all plays in this range</p>
        </div>
      </section>

      {!stats.hasData ? (
        <p className={styles.notice}>
          No plays in this range. Try another period, or{' '}
          <Link href="/app" className={styles.footerLink}>
            generate a report
          </Link>{' '}
          for an account with listening history.
        </p>
      ) : null}
      {stats.sparse ? (
        <p className={styles.notice}>
          Only {numberFormatter.format(totals.scrobbles)} plays in this range — the distributions
          below are shown for completeness, but a period this quiet says little about your listening.
        </p>
      ) : null}
      {truncated ? (
        <p className={styles.notice}>
          The range hit the server's listen limit, so the view may omit the oldest plays. Choose a
          shorter range for a complete picture.
        </p>
      ) : null}

      <div className={styles.charts}>
        <DonutChart
          rows={stats.topArtists}
          total={totals.scrobbles}
          title="Top 5 artist share"
          note="how much of the range the five biggest artists account for"
          otherLabel="Other artists"
        />
        <ActiveDaysWaffle activeDays={stats.range.activeDays} days={stats.range.days} />
      </div>

      {isYear ? (
        <YearSection
          year={year}
          genreEvolution={genreEvolution}
          newArtists={newArtists}
          busiestWeek={stats.busiestWeek}
        />
      ) : null}

      <ComparisonSection comparison={comparison} />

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
            <span className={styles.cardTitle}>Cumulative plays</span>
            <span className={styles.cardNote}>running total across the range</span>
          </figcaption>
          <CumulativeChart points={stats.cumulative} />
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

        <HourWeekdayMatrix matrix={stats.hourWeekday} />
        <GenreBars tags={stats.tagBars} />
        <TreemapChart
          rows={stats.topArtists}
          title="Artist share"
          note="the biggest acts, sized by their share of all plays"
        />
        <TreemapChart
          rows={stats.topAlbums}
          title="Album share"
          note="the records, sized by their share of all plays"
        />
      </div>

      <figure className={`${styles.card} ${styles.cloudCard}`}>
        <figcaption className={styles.figureCaption}>
          <span className={styles.cardTitle}>Genres and tags</span>
          <span className={styles.cardNote}>
            weighted by the playcount of the artists they describe
          </span>
        </figcaption>
        {stats.tags.length === 0 ? (
          <p className={styles.cardNote}>No tags were available for this range.</p>
        ) : (
          <ol className={styles.tagRank}>
            {stats.tags.map((tag, index) => (
              <li key={tag.name} className={styles.tagRankRow}>
                <span className={styles.tagRankNumber} aria-hidden="true">
                  {index + 1}
                </span>
                <a
                  className={`${styles.tagRankName} ${styles.tagLink}`}
                  href={tagUrl(tag.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${tag.name} on MusicBrainz`}
                >
                  {tag.name}
                </a>
                <span className={styles.tagRankTrack} aria-hidden="true">
                  <span
                    className={styles.tagRankFill}
                    style={{ width: `${Math.round(tag.weight * 100)}%` }}
                  />
                </span>
                <span className={styles.tagRankCount}>{numberFormatter.format(tag.count)}</span>
              </li>
            ))}
          </ol>
        )}
      </figure>

      <div className={styles.tables}>
        <TopTable
          id="top-artists"
          title={isYear ? 'Top artists of the year' : 'Top artists'}
          rows={stats.topArtists}
          kind="artist"
        />
        <TopTable
          id="top-albums"
          title={isYear ? 'Top albums of the year' : 'Top albums'}
          rows={stats.topAlbums}
          kind="album"
        />
        <TopTable
          id="top-tracks"
          title={isYear ? 'Top tracks of the year' : 'Top tracks'}
          rows={stats.topTracks}
          kind="track"
        />
      </div>

      <footer className={styles.footer}>
        <p>
          Every number comes from the listens fetched for this range (or the report cached in this
          browser); the page never invents a value.{' '}
          <Link href="/app" className={styles.footerLink}>
            Back to the generator
          </Link>
        </p>
      </footer>

      <SiteFooter compact />
    </>
  );
}
