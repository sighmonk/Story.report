import Link from 'next/link';
import { cookies } from 'next/headers';

import ChartZoom from '../../components/ChartZoom';
import SiteFooter from '../../components/SiteFooter';
import StatsAccountForm from '../../components/StatsAccountForm';
import StatsExport from '../../components/StatsExport';
import StatsPeriodPicker from '../../components/StatsPeriodPicker';
import Tooltip from '../../components/Tooltip';
import TreemapZoom from '../../components/TreemapZoom';
import { getRunId } from '../../lib/runs.js';
import { entityLinks, profileUrl, tagUrl } from '../../lib/music-links.js';
import { sourceLabel as sourceName } from '../../lib/sources.js';
import {
  buildHeatmapWeeks,
  buildShareSegments,
  buildStatsView,
  buildTreemap,
  formatListeningTime,
  formatPercent,
  sortTags,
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
    'A standalone statistics view for a month, a year or a custom range: plays per day, hour and weekday, genres, top artists, albums and tracks, comparisons, discovery suggestions and CSV/SVG exports.',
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
  return sourceName(source);
}

async function loadCachedReport(runId) {
  if (!runId) return null;
  const result = await storage.readReportJson(runId);
  return result.report || null;
}

// Shared caption: the title and note stack on the left, the expand control
// sits at the end of the same row.
function CardCaption({ title, note, children }) {
  return (
    <figcaption className={styles.figureCaption}>
      <div className={styles.figureHeading}>
        <span className={styles.cardTitle}>{title}</span>
        <span className={styles.cardNote}>{note}</span>
      </div>
      {children}
    </figcaption>
  );
}

// Analytics cards start open and carry the caption as their native summary, so
// collapsing one needs no client JavaScript.
function CollapsibleCard({ title, note, className = '', actions, children }) {
  return (
    <details className={`${styles.card}${className ? ` ${className}` : ''}`} open>
      <summary className={styles.figureCaption}>
        <span className={styles.figureHeading}>
          <h2 className={styles.cardTitle}>{title}</h2>
          {note ? <span className={styles.cardNote}>{note}</span> : null}
        </span>
        <span className={styles.cardActions}>
          {actions}
          <span className={styles.chevron} aria-hidden="true" />
        </span>
      </summary>
      {children}
    </details>
  );
}

function BarChart({ rows, detail = false }) {
  const peak = rows.reduce((max, row) => Math.max(max, row.count), 0);

  return (
    <ul className={styles.bars}>
      {rows.map((row) => {
        const share = peak ? row.count / peak : 0;
        return (
          <Tooltip
            key={row.label}
            label={`${row.label} · ${numberFormatter.format(row.count)} ${row.count === 1 ? 'play' : 'plays'}`}
          >
            <li
              className={`${styles.barRow}${detail ? ` ${styles.barRowDetail}` : ''}`}
              tabIndex={0}
            >
              <span className={styles.barLabel}>{row.label}</span>
              <span className={styles.barTrack}>
                <span
                  className={styles.barFill}
                  style={{ width: `${Math.round(share * 100)}%` }}
                />
              </span>
              <span className={styles.barValue}>{numberFormatter.format(row.count)}</span>
              {detail ? (
                <span className={styles.barShare}>{formatPercent(share)} of peak</span>
              ) : null}
            </li>
          </Tooltip>
        );
      })}
    </ul>
  );
}

function CumulativeChart({ points, expanded = false }) {
  if (!points?.length) return null;
  const width = expanded ? 1600 : 900;
  const height = expanded ? 420 : 300;
  const left = expanded ? 104 : 66;
  const right = expanded ? 44 : 28;
  const top = expanded ? 66 : 48;
  const bottom = expanded ? 58 : 44;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const max = Math.max(1, ...points.map((point) => point.cumulative));
  const xAt = (index) => left + (plotWidth * index) / Math.max(1, points.length - 1);
  const yAt = (value) => top + plotHeight - (value / max) * plotHeight;
  const coordinates = points.map(
    (point, index) => `${xAt(index).toFixed(1)},${yAt(point.cumulative).toFixed(1)}`
  );
  const last = points[points.length - 1];
  const ticks = [1, 0.5, 0].map((factor) => ({
    value: Math.round(max * factor),
    y: yAt(max * factor),
  }));
  const labelCount = Math.min(expanded ? 6 : 3, points.length);
  const labelIndexes = [
    ...new Set(
      Array.from({ length: labelCount }, (_, index) =>
        Math.round((index * (points.length - 1)) / Math.max(1, labelCount - 1))
      )
    ),
  ];

  return (
    <svg
      className={styles.cumulative}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Cumulative plays from ${points[0].date} to ${last.date}, ending at ${numberFormatter.format(last.cumulative)} plays.`}
    >
      {ticks.map((tick, index) => (
        <g key={`tick-${index}`}>
          <line
            x1={left}
            y1={tick.y}
            x2={width - right}
            y2={tick.y}
            stroke={tick.value === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)'}
            strokeWidth="2"
          />
          <text x={left - 12} y={tick.y + 7} fontSize="22" fill="#8a8a8a" textAnchor="end">
            {numberFormatter.format(tick.value)}
          </text>
        </g>
      ))}
      <polyline
        points={coordinates.join(' ')}
        fill="none"
        stroke="#e8d5a3"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.map((point, index) => (
        <g key={point.date}>
          <circle cx={xAt(index)} cy={yAt(point.cumulative)} r="5" fill="#e8d5a3" />
          <circle cx={xAt(index)} cy={yAt(point.cumulative)} r="16" fill="transparent">
            <title>
              {`${point.date} · ${numberFormatter.format(point.count)} ${point.count === 1 ? 'play' : 'plays'} · ${numberFormatter.format(point.cumulative)} total`}
            </title>
          </circle>
        </g>
      ))}
      <text x={width - right} y={expanded ? 42 : 32} fontSize="24" fill="#bdb7ab" textAnchor="end">
        {numberFormatter.format(last.cumulative)} plays
      </text>
      {labelIndexes.map((index) => (
        <text
          key={`label-${index}`}
          x={xAt(index)}
          y={height - 14}
          fontSize="22"
          fill="#8a8a8a"
          textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
        >
          {points[index].date}
        </text>
      ))}
    </svg>
  );
}

function matrixPeak(matrix) {
  const peak = matrix.cells.reduce(
    (best, cell) => (cell.count > best.count ? cell : best),
    matrix.cells[0]
  );
  return { peak, peakRow: matrix.rows.find((row) => row.weekday === peak.weekday) };
}

function HourWeekdayBody({ matrix, expanded = false }) {
  if (!matrix?.cells?.length) return null;
  const hourStep = expanded ? 3 : 6;

  return (
    <div className={styles.matrix} aria-hidden="true">
      <span />
      {Array.from({ length: 24 }, (_, hour) => (
        <span key={`h-${hour}`} className={styles.matrixHour}>
          {hour % hourStep === 0 ? String(hour).padStart(2, '0') : ''}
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
                title={`${row.label} ${String(cell.hour).padStart(2, '0')}:00 · ${numberFormatter.format(cell.count)} ${cell.count === 1 ? 'play' : 'plays'}`}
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
  );
}

function GenreBars({ tags, limit = 8 }) {
  if (!tags?.length) return null;
  const peak = Math.max(1, ...tags.map((tag) => tag.count));
  return (
    <ul className={styles.genreBars}>
      {tags.slice(0, limit).map((tag) => (
        <Tooltip
          key={tag.name}
          label={`${tag.name} · ${numberFormatter.format(tag.count)} weighted plays · ${formatPercent(tag.count / peak)} of the top genre`}
        >
          <li className={styles.genreRow}>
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
        </Tooltip>
      ))}
    </ul>
  );
}

const SHARE_COLORS = ['#e8d5a3', '#c9b184', '#a88e66', '#826b4b', '#5c4a33'];
const OTHER_COLOR = 'rgba(255, 255, 255, 0.18)';

function DonutBody({ rows, total, title, otherLabel, expanded = false }) {
  const { segments, other } = buildShareSegments(rows, total, { limit: 5, otherLabel });
  if (!segments.length) return null;
  const slices = other ? [...segments, other] : segments;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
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
            >
              <title>
                {`${slice.label} · ${numberFormatter.format(slice.count)} plays · ${formatPercent(slice.share)}`}
              </title>
            </circle>
          );
          offset += length;
          return circle;
        })}
      </svg>
      <ul className={styles.donutLegend}>
        {slices.map((slice, index) => (
          <Tooltip
            key={slice.key}
            label={`${slice.label} · ${numberFormatter.format(slice.count)} plays · ${formatPercent(slice.share)}`}
          >
            <li>
              <span
                className={styles.legendSwatch}
                style={{
                  background: index < SHARE_COLORS.length ? SHARE_COLORS[index] : OTHER_COLOR,
                }}
                aria-hidden="true"
              />
              <span className={styles.legendName}>{slice.label}</span>
              <span className={styles.legendValue}>
                {formatPercent(slice.share)}
                {expanded ? ` · ${numberFormatter.format(slice.count)}` : ''}
              </span>
            </li>
          </Tooltip>
        ))}
      </ul>
    </div>
  );
}

function TreemapBody({ rows, title, limit = 8, expanded = false, total, otherLabel }) {
  const { items } = buildTreemap(rows, { limit, total, otherLabel });
  if (!items.length) return null;

  return (
    <>
      <TreemapZoom
        className={styles.treemap}
        label={`${title}: ${items
          .map((item) => `${item.label} ${formatPercent(item.share)}`)
          .join(', ')}`}
      >
        {items.map((item, index) => (
          <Tooltip
            key={`${item.key}-${index}`}
            label={`${item.label} · ${numberFormatter.format(item.value)} plays · ${formatPercent(item.share)}`}
          >
            <span
              className={`${styles.treemapCell}${item.artwork ? ` ${styles.treemapCellArtwork}` : ''}${
                item.isOther ? ` ${styles.treemapCellOther}` : ''
              }`}
              tabIndex={0}
              style={{
                left: `${item.x}%`,
                top: `${item.y}%`,
                width: `${item.w}%`,
                height: `${item.h}%`,
                background: item.isOther ? undefined : SHARE_COLORS[index % SHARE_COLORS.length],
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
          </Tooltip>
        ))}
      </TreemapZoom>
      <details className={styles.details} open={expanded || undefined}>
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
    </>
  );
}

function HeatmapBody({ perDay, label, expanded = false }) {
  const playedDays = perDay.filter((day) => day.count > 0);
  const { weeks, weekdays } = buildHeatmapWeeks(perDay);

  return (
    <>
      <div
        className={styles.heatmap}
        role="img"
        aria-label={label}
        style={{ '--heatmap-weeks': String(Math.max(1, weeks.length)) }}
      >
        <div className={styles.heatmapMonthRow} aria-hidden="true">
          <span />
          <div className={styles.heatmapMonths}>
            {weeks.map((week) => (
              <span key={week.key} className={styles.heatmapMonth}>
                {week.label}
              </span>
            ))}
          </div>
        </div>
        <div className={styles.heatmapBody} aria-hidden="true">
          <div className={styles.heatmapWeekdays}>
            {weekdays.map((day) => (
              <span key={day.weekday}>{day.short.slice(0, 1)}</span>
            ))}
          </div>
          <div className={styles.heatmapGrid}>
            {weeks.map((week) =>
              week.days.map((day, index) =>
                day ? (
                  <span
                    key={`${week.key}-${day.date}`}
                    className={`${styles.heatCell} ${styles[`heat${day.level}`]}`}
                    title={`${day.date} · ${numberFormatter.format(day.count)} ${day.count === 1 ? 'play' : 'plays'}`}
                  />
                ) : (
                  <span key={`${week.key}-empty-${index}`} className={styles.heatCellEmpty} />
                )
              )
            )}
          </div>
        </div>
      </div>
      <div className={styles.legend} aria-hidden="true">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} className={`${styles.heatCell} ${styles[`heat${level}`]}`} />
        ))}
        <span>More</span>
      </div>
      <details className={styles.details} open={expanded || undefined}>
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
    </>
  );
}

const CLUSTER_COLORS = [
  '#e8d5a3',
  '#9bb8a3',
  '#9aa7c7',
  '#c79aa7',
  '#a9c79a',
  '#c7b89a',
  '#9ac2c7',
  '#b29ac7',
];

function clusterColor(index) {
  return CLUSTER_COLORS[index % CLUSTER_COLORS.length];
}

function truncateLabel(value, limit) {
  const text = String(value || '');
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

// Monotone chain: the cluster outline the map draws behind its nodes.
function convexHull(points) {
  if (points.length < 3) return points;
  const sorted = points
    .slice()
    .sort((left, right) => left.x - right.x || left.y - right.y);
  const cross = (origin, a, b) =>
    (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper = [];
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const point = sorted[index];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) {
      upper.pop();
    }
    upper.push(point);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Circles that sit on top of each other read as one blob; nudging them apart
// keeps the MDS neighbourhoods while leaving every node visible. Deterministic:
// the same coordinates always resolve to the same layout.
function separateNodes(points, radii, { width, height, pad, gap = 10, iterations = 60 }) {
  const keys = [...points.keys()];
  for (let step = 0; step < iterations; step += 1) {
    let moved = false;
    for (let i = 0; i < keys.length; i += 1) {
      for (let j = i + 1; j < keys.length; j += 1) {
        const left = points.get(keys[i]);
        const right = points.get(keys[j]);
        const dx = right.x - left.x;
        const dy = right.y - left.y;
        const distance = Math.hypot(dx, dy);
        const minimum = radii.get(keys[i]) + radii.get(keys[j]) + gap;
        if (distance >= minimum) continue;
        const push = (minimum - distance) / 2 + 0.5;
        const nx = distance > 0.01 ? dx / distance : 1;
        const ny = distance > 0.01 ? dy / distance : 0;
        left.x -= nx * push;
        left.y -= ny * push;
        right.x += nx * push;
        right.y += ny * push;
        moved = true;
      }
    }
    for (const point of points.values()) {
      point.x = Math.min(Math.max(point.x, pad), width - pad);
      point.y = Math.min(Math.max(point.y, pad), height - pad);
    }
    if (!moved) break;
  }
}

function boxesOverlap(left, right) {
  return !(
    left.right < right.left ||
    left.left > right.right ||
    left.bottom < right.top ||
    left.top > right.bottom
  );
}

// Labels are placed below a node, then above it; a label that would cover
// another node or an already placed label is dropped, because the legend below
// the map lists every artist anyway.
function placeLabels({ nodes, points, radii, width, height, fontSize, charWidth = 0.54 }) {
  const placed = [];
  const nodeBoxes = nodes.map((node) => {
    const point = points.get(node.key);
    const radius = radii.get(node.key);
    return {
      left: point.x - radius,
      right: point.x + radius,
      top: point.y - radius,
      bottom: point.y + radius,
    };
  });
  const sorted = nodes
    .slice()
    .sort((left, right) => right.share - left.share || left.name.localeCompare(right.name, 'en'));

  for (const node of sorted) {
    const point = points.get(node.key);
    const radius = radii.get(node.key);
    const text = truncateLabel(node.name, 22);
    const fullWidth = text.length * fontSize * charWidth;
    const halfWidth = fullWidth / 2;
    const candidates = [
      { x: point.x, y: point.y + radius + fontSize, anchor: 'middle' },
      { x: point.x, y: point.y - radius - fontSize * 0.35, anchor: 'middle' },
      { x: point.x + radius + 8, y: point.y + fontSize * 0.35, anchor: 'start' },
      { x: point.x - radius - 8, y: point.y + fontSize * 0.35, anchor: 'end' },
    ];
    for (const candidate of candidates) {
      const left =
        candidate.anchor === 'start'
          ? candidate.x
          : candidate.anchor === 'end'
            ? candidate.x - fullWidth
            : candidate.x - halfWidth;
      const box = {
        left,
        right: left + fullWidth,
        top: candidate.y - fontSize,
        bottom: candidate.y + fontSize * 0.3,
      };
      if (box.left < 4 || box.right > width - 4 || box.top < 4 || box.bottom > height - 4) continue;
      const collides =
        placed.some((other) => boxesOverlap(box, other)) ||
        nodeBoxes.some((other) => boxesOverlap(box, other));
      if (collides) continue;
      placed.push({ ...box, ...candidate, text });
      break;
    }
  }

  return placed.filter((box) => box.text);
}

function ArtistMapChart({ map, expanded = false }) {
  if (!map?.nodes?.length) return null;
  const width = expanded ? 1200 : 900;
  const height = expanded ? 780 : 520;
  const pad = expanded ? 100 : 90;
  const fontSize = expanded ? 22 : 20;
  const innerWidth = width - pad * 2;
  const innerHeight = height - pad * 2;
  const project = (node) => ({
    x: pad + ((node.x + 1) / 2) * innerWidth,
    y: pad + ((node.y + 1) / 2) * innerHeight,
  });
  const points = new Map(map.nodes.map((node) => [node.key, project(node)]));
  const maxShare = Math.max(...map.nodes.map((node) => node.share), 0.0001);
  const radii = new Map(
    map.nodes.map((node) => [node.key, 8 + (node.share / maxShare) * 18])
  );
  separateNodes(points, radii, { width, height, pad });
  const labels = placeLabels({ nodes: map.nodes, points, radii, width, height, fontSize });
  const label = `Artist map: ${map.clusters
    .map((cluster) => `${cluster.label} (${cluster.members.join(', ')})`)
    .join('; ')}.`;

  return (
    <svg
      className={styles.artistMap}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      {map.clusters.map((cluster) => {
        const members = map.nodes.filter((node) => node.cluster === cluster.index);
        const hull = convexHull(members.map((node) => points.get(node.key)));
        if (hull.length < 3) return null;
        const centroid = hull.reduce(
          (sum, point) => ({ x: sum.x + point.x / hull.length, y: sum.y + point.y / hull.length }),
          { x: 0, y: 0 }
        );
        const outline = hull
          .map((point) => ({
            x: centroid.x + (point.x - centroid.x) * 1.18,
            y: centroid.y + (point.y - centroid.y) * 1.18,
          }))
          .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
          .join(' ');
        return (
          <polygon
            key={`hull-${cluster.index}`}
            points={outline}
            fill={clusterColor(cluster.index)}
            fillOpacity="0.1"
            stroke={clusterColor(cluster.index)}
            strokeOpacity="0.35"
            strokeWidth="2"
          />
        );
      })}
      {map.edges.map((edge) => {
        const from = points.get(edge.a);
        const to = points.get(edge.b);
        if (!from || !to) return null;
        const left = map.nodes.find((node) => node.key === edge.a);
        const right = map.nodes.find((node) => node.key === edge.b);
        return (
          <line
            key={`${edge.a}-${edge.b}`}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="#e8d5a3"
            strokeOpacity={0.12 + edge.score * 0.45}
            strokeWidth={1 + edge.score * 3}
            strokeLinecap="round"
          >
            <title>{`${left?.name} – ${right?.name} · ${formatPercent(edge.score)} similar`}</title>
          </line>
        );
      })}
      {map.nodes.map((node) => {
        const point = points.get(node.key);
        const radius = radii.get(node.key);
        return (
          <circle
            key={node.key}
            cx={point.x}
            cy={point.y}
            r={radius}
            fill={clusterColor(node.cluster)}
            fillOpacity="0.92"
            stroke="rgba(8, 8, 10, 0.55)"
            strokeWidth="2"
          >
            <title>
              {`${node.name} · ${numberFormatter.format(node.playcount)} plays · ${node.genres.join(', ')}`}
            </title>
          </circle>
        );
      })}
      {labels.map((labelItem) => (
        <text
          key={`label-${labelItem.text}-${labelItem.x.toFixed(0)}`}
          x={labelItem.x}
          y={labelItem.y}
          fontSize={fontSize}
          textAnchor={labelItem.anchor}
          fill="#bdb7ab"
        >
          {labelItem.text}
        </text>
      ))}
    </svg>
  );
}

function ArtistMapLegend({ map }) {
  return (
    <ul className={styles.clusterLegend}>
      {map.clusters.map((cluster) => (
        <li key={cluster.index}>
          <span
            className={styles.legendSwatch}
            style={{ background: clusterColor(cluster.index) }}
            aria-hidden="true"
          />
          <span className={styles.clusterLabel}>{cluster.label}</span>
          <span className={styles.legendValue}>
            {cluster.size} {cluster.size === 1 ? 'artist' : 'artists'} ·{' '}
            {formatPercent(cluster.share)}
          </span>
          <ul className={styles.clusterMembers}>
            {map.nodes
              .filter((node) => node.cluster === cluster.index)
              .map((node) => (
                <Tooltip
                  key={node.key}
                  label={`${node.name} · ${numberFormatter.format(node.playcount)} plays · ${node.genres.join(', ')}`}
                >
                  <li className={styles.clusterMember}>{node.name}</li>
                </Tooltip>
              ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function ArtistMapTable({ map }) {
  return (
    <table className={styles.visuallyHidden}>
      <caption>Artist map clusters</caption>
      <thead>
        <tr>
          <th scope="col">Cluster</th>
          <th scope="col">Artists</th>
        </tr>
      </thead>
      <tbody>
        {map.clusters.map((cluster) => (
          <tr key={cluster.index}>
            <th scope="row">{cluster.label}</th>
            <td>{cluster.members.join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CoherenceSummary({ coherence }) {
  return (
    <>
      <p className={styles.coherenceLabel}>{coherence.label}</p>
      <p className={styles.cardNote}>
        {coherence.knownTransitions === 1
          ? 'From one artist change between neighbouring plays in this range.'
          : `From ${numberFormatter.format(coherence.knownTransitions)} artist changes between neighbouring plays in this range.`}
      </p>
      <dl className={styles.coherenceGrid}>
        <div>
          <dt>Transition similarity</dt>
          <dd>{formatPercent(coherence.transitionSimilarity)}</dd>
        </div>
        <div>
          <dt>Stays in a cluster</dt>
          <dd>{formatPercent(coherence.sameClusterShare)}</dd>
        </div>
        <div>
          <dt>Dominant genre</dt>
          <dd>{formatPercent(coherence.dominantGenreShare)}</dd>
        </div>
        <div>
          <dt>Genre spread</dt>
          <dd>{coherence.entropy.toFixed(1)} bits</dd>
        </div>
      </dl>
      <details className={styles.details}>
        <summary className={styles.summary}>Genre shares</summary>
        <ul className={styles.dayList}>
          {coherence.genres.map((genre) => (
            <li key={genre.name}>
              <span>{genre.name}</span>
              <span>{formatPercent(genre.share)}</span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function ActiveDaysWaffle({ activeDays, days }) {
  if (!days) return null;
  const filled = Math.min(100, Math.max(0, Math.round((activeDays / days) * 100)));

  return (
    <figure className={styles.card}>
      <CardCaption
        title="Active days"
        note={`${numberFormatter.format(activeDays)} of ${numberFormatter.format(days)} days had a play`}
      />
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

function TopTable({ title, rows, emptyNote, kind }) {
  const peak = rows.reduce((max, row) => Math.max(max, row.playcount), 0);
  return (
    <CollapsibleCard title={title}>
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
    </CollapsibleCard>
  );
}

// The header and the footer repeat the same three destinations, with the
// labels the landing page uses.
function StatsNav() {
  return (
    <nav className={styles.siteNav} aria-label="Site">
      <Link href="/" className={styles.navLink}>
        Home
      </Link>
      <Link href="/app" className={styles.navLink}>
        Create report
      </Link>
      <Link href="/wrapped" className={styles.navLink}>
        Yearly wrapped
      </Link>
    </nav>
  );
}

function Header({ slug, rangeLabel, generatedAt, source, hasReport = false }) {
  const profileHref = profileUrl(source, slug);
  return (
    <header className={styles.header}>
      <StatsNav />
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

const DISCOVERY_KINDS = { artist: 'Artist', album: 'Album', track: 'Track' };

// Honest suggestions: these come from ListenBrainz similarity and
// collaborative-filtering data, never from the range's own plays.
function DiscoverySection({ discovery }) {
  const suggestions = Array.isArray(discovery?.suggestions)
    ? discovery.suggestions.filter((suggestion) => suggestion?.name)
    : [];
  if (!suggestions.length) return null;

  return (
    <section className={styles.card} aria-labelledby="discovery-heading">
      <h2 id="discovery-heading" className={styles.cardTitle}>
        Beyond your rotation
      </h2>
      <p className={styles.cardNote}>
        Suggestions from ListenBrainz similarity and collaborative-filtering data — not plays in
        this range.
      </p>
      <ul className={styles.discoveryGrid}>
        {suggestions.map((suggestion) => {
          const links = entityLinks(suggestion.kind, {
            name: suggestion.name,
            artist: suggestion.artist,
            mbid: suggestion.mbid,
            deezerId: suggestion.deezerId,
          });
          const meta = [
            suggestion.artist && suggestion.artist !== suggestion.name ? suggestion.artist : null,
            suggestion.year || suggestion.release,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <li key={`${suggestion.kind}-${suggestion.name}`} className={styles.discoveryTile}>
              {suggestion.imageUrl ? (
                <img
                  className={styles.discoveryArt}
                  src={suggestion.imageUrl}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <div
                  className={`${styles.discoveryArt} ${styles.discoveryArtFallback}`}
                  aria-hidden="true"
                >
                  {suggestion.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <p className={styles.discoveryKind}>
                {DISCOVERY_KINDS[suggestion.kind] || 'Suggestion'}
              </p>
              <p className={styles.discoveryName}>{suggestion.name}</p>
              {meta ? <p className={styles.discoveryMeta}>{meta}</p> : null}
              <p className={styles.discoveryReason}>{suggestion.reason}</p>
              {links.length ? (
                <p className={styles.discoveryLinks}>
                  {links.map((link) => (
                    <a
                      key={link.service}
                      className={styles.footerLink}
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {link.label}
                    </a>
                  ))}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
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
            artistMap={statsEntry?.artistMap || null}
            coherence={statsEntry?.coherence || null}
            albumTags={statsEntry?.albumTags || []}
            trackTags={statsEntry?.trackTags || []}
            discovery={statsEntry?.discovery || null}
          />
        </>
      )}
    </main>
  );
}

function StatisticsBody({
  stats,
  year,
  comparison,
  genreEvolution,
  newArtists,
  truncated,
  artistMap,
  coherence,
  albumTags = [],
  trackTags = [],
  discovery = null,
}) {
  const { totals } = stats;
  const listening = totals.listeningTime;
  const heatmapLabel = stats.range.busiestDay
    ? `Calendar heatmap of plays per day. Busiest day ${stats.range.busiestDay.date} with ${numberFormatter.format(stats.range.busiestDay.count)} plays.`
    : 'Calendar heatmap of plays per day.';
  const heatmapNote = stats.range.busiestDay
    ? `Busiest day ${stats.range.busiestDay.date} with ${numberFormatter.format(stats.range.busiestDay.count)} plays`
    : 'Every day in the range was silent';
  const isYear = Boolean(year);

  const hourRows = stats.hours.map((hour) => ({ label: hour.label, count: hour.count }));
  const weekdayRows = stats.weekdays.map((day) => ({ label: day.short, count: day.count }));
  const hasMatrix = Boolean(stats.hourWeekday?.cells?.length);
  const { peak: matrixTop, peakRow: matrixTopRow } = hasMatrix
    ? matrixPeak(stats.hourWeekday)
    : { peak: null, peakRow: null };
  const matrixNote = hasMatrix
    ? matrixTop.count
      ? `Peak: ${String(matrixTop.hour).padStart(2, '0')}:00 on ${matrixTopRow?.label || 'a weekday'} with ${numberFormatter.format(matrixTop.count)} plays`
      : 'No plays in this range'
    : '';
  const matrixLabel = `Hour by weekday heatmap. ${
    matrixTop?.count
      ? `Peak ${String(matrixTop.hour).padStart(2, '0')}:00 on ${matrixTopRow?.label}.`
      : 'No plays.'
  }`;
  const artistShareNote = 'the biggest acts, sized by their share of all plays';
  const albumShareNote = 'the records, sized by their share of all plays';
  const tagNote = 'weighted plays: each artist has its plays split across its tags by votes';
  const albumNote = 'weighted plays: each release has its plays split across its genres by votes';
  const trackNote = 'weighted plays: each recording has its plays split across its tags by votes';
  const sortedTags = sortTags(stats.tags);
  const tagPeak = sortedTags.reduce((max, tag) => Math.max(max, tag.count), 0);
  const tagRows = sortedTags.map((tag, index) => {
    const weight = Number.isFinite(tag.weight) ? tag.weight : tagPeak ? tag.count / tagPeak : 0;
    return (
      <Tooltip
        key={tag.name}
        label={`${tag.name} · ${numberFormatter.format(tag.count)} weighted plays · ${formatPercent(weight)} of the top tag`}
      >
        <li className={styles.tagRankRow}>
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
              style={{ width: `${Math.round(weight * 100)}%` }}
            />
          </span>
          <span className={styles.tagRankCount}>{numberFormatter.format(tag.count)}</span>
        </li>
      </Tooltip>
    );
  });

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
        <figure className={`${styles.card} ${styles.donutCard}`}>
          <CardCaption
            title="Top 5 artist share"
            note="how much of the range the five biggest artists account for"
          />
          <DonutBody
            rows={stats.topArtists}
            total={totals.scrobbles}
            title="Top 5 artist share"
            otherLabel="Other artists"
          />
        </figure>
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

      <DiscoverySection discovery={discovery} />

      <ComparisonSection comparison={comparison} />

      {artistMap?.hasEnough ? (
        <div className={styles.charts}>
          <figure className={`${styles.card} ${styles.artistMapCard}`}>
            <CardCaption
              title="Your artist map"
              note="artists with shared genres sit closer together; colour marks a cluster"
            >
              <ChartZoom
                title="Your artist map"
                note="artists with shared genres sit closer together; colour marks a cluster"
                large={
                  <div className={styles.zoomLarge}>
                    <ArtistMapChart map={artistMap} expanded />
                    <ArtistMapLegend map={artistMap} />
                  </div>
                }
              />
            </CardCaption>
            <ArtistMapChart map={artistMap} />
            <ArtistMapLegend map={artistMap} />
            <ArtistMapTable map={artistMap} />
          </figure>

          {coherence?.label ? (
            <figure className={styles.card}>
              <CardCaption
                title="How connected"
                note="from the neighbouring plays of this range only"
              />
              <CoherenceSummary coherence={coherence} />
            </figure>
          ) : null}
        </div>
      ) : (
        <p className={styles.notice}>
          The artist map and the coherence numbers need genre tags for at least five artists in the
          range. Fetch this period to see them — a monthly report cached in this browser carries no
          per-artist tags.
        </p>
      )}

      <div className={styles.charts}>
        <CollapsibleCard
          title="Plays per day"
          note={heatmapNote}
          className={styles.heatmapCard}
          actions={
            <ChartZoom
              title="Plays per day"
              note={heatmapNote}
              large={
                <div className={styles.zoomLarge}>
                  <HeatmapBody
                    perDay={stats.perDay}
                    label={heatmapLabel}
                    expanded
                  />
                </div>
              }
            />
          }
        >
          <HeatmapBody perDay={stats.perDay} label={heatmapLabel} />
        </CollapsibleCard>

        <CollapsibleCard
          title="Cumulative plays"
          note="running total across the range"
          className={styles.cumulativeCard}
          actions={
            <ChartZoom
              title="Cumulative plays"
              note="running total across the range"
              large={
                <div className={styles.zoomLarge}>
                  <CumulativeChart points={stats.cumulative} expanded />
                </div>
              }
            />
          }
        >
          <CumulativeChart points={stats.cumulative} />
        </CollapsibleCard>

        <CollapsibleCard
          title="Hour of day"
          note="when the plays started, local time"
          actions={
            <ChartZoom
              title="Hour of day"
              note="when the plays started, local time"
              large={
                <div className={styles.zoomLarge}>
                  <BarChart rows={hourRows} detail />
                </div>
              }
            />
          }
        >
          <BarChart rows={hourRows} />
        </CollapsibleCard>

        <CollapsibleCard
          title="Day of week"
          note="Monday first, local time"
          actions={
            <ChartZoom
              title="Day of week"
              note="Monday first, local time"
              large={
                <div className={styles.zoomLarge}>
                  <BarChart rows={weekdayRows} detail />
                </div>
              }
            />
          }
        >
          <BarChart rows={weekdayRows} />
        </CollapsibleCard>

        {hasMatrix ? (
          <CollapsibleCard
            title="Hour by weekday"
            note={matrixNote}
            actions={
              <ChartZoom
                title="Hour by weekday"
                note={matrixNote}
                large={
                  <div className={styles.zoomLarge}>
                    <div className={styles.matrixWrap} role="img" aria-label={matrixLabel}>
                      <HourWeekdayBody matrix={stats.hourWeekday} expanded />
                    </div>
                  </div>
                }
              />
            }
          >
            <div className={styles.matrixWrap} role="img" aria-label={matrixLabel}>
              <HourWeekdayBody matrix={stats.hourWeekday} />
            </div>
          </CollapsibleCard>
        ) : null}

        {stats.tagBars?.length ? (
          <CollapsibleCard
            title="Artist genres"
            note={tagNote}
            actions={
              <ChartZoom
                title="Artist genres"
                note={tagNote}
                large={
                  <div className={styles.zoomLarge}>
                    <GenreBars tags={stats.tagBars} limit={stats.tagBars.length} />
                  </div>
                }
              />
            }
          >
            <GenreBars tags={stats.tagBars} />
          </CollapsibleCard>
        ) : null}

        {albumTags.length ? (
          <CollapsibleCard
            title="Album genres"
            note={albumNote}
            actions={
              <ChartZoom
                title="Album genres"
                note={albumNote}
                large={
                  <div className={styles.zoomLarge}>
                    <GenreBars tags={albumTags} limit={albumTags.length} />
                  </div>
                }
              />
            }
          >
            <GenreBars tags={albumTags} />
          </CollapsibleCard>
        ) : null}

        {trackTags.length ? (
          <CollapsibleCard
            title="Track tags"
            note={trackNote}
            actions={
              <ChartZoom
                title="Track tags"
                note={trackNote}
                large={
                  <div className={styles.zoomLarge}>
                    <GenreBars tags={trackTags} limit={trackTags.length} />
                  </div>
                }
              />
            }
          >
            <GenreBars tags={trackTags} />
          </CollapsibleCard>
        ) : null}

        {stats.topArtists?.length ? (
          <CollapsibleCard
            title="Artist share"
            note={artistShareNote}
            className={styles.treemapCard}
            actions={
              <ChartZoom
                title="Artist share"
                note={artistShareNote}
                large={
                  <div className={styles.zoomLarge}>
                    <TreemapBody
                      rows={stats.topArtists}
                      title="Artist share"
                      limit={12}
                      total={totals.scrobbles}
                      otherLabel="Other artists"
                      expanded
                    />
                  </div>
                }
              />
            }
          >
            <TreemapBody
              rows={stats.topArtists}
              title="Artist share"
              total={totals.scrobbles}
              otherLabel="Other artists"
            />
          </CollapsibleCard>
        ) : null}

        {stats.topAlbums?.length ? (
          <CollapsibleCard
            title="Album share"
            note={albumShareNote}
            className={styles.treemapCard}
            actions={
              <ChartZoom
                title="Album share"
                note={albumShareNote}
                large={
                  <div className={styles.zoomLarge}>
                    <TreemapBody
                      rows={stats.topAlbums}
                      title="Album share"
                      limit={12}
                      total={totals.scrobbles}
                      otherLabel="Other albums"
                      expanded
                    />
                  </div>
                }
              />
            }
          >
            <TreemapBody
              rows={stats.topAlbums}
              title="Album share"
              total={totals.scrobbles}
              otherLabel="Other albums"
            />
          </CollapsibleCard>
        ) : null}
      </div>

      <CollapsibleCard
        title="Genres and tags"
        note={tagNote}
        className={styles.cloudCard}
        actions={
          stats.tags.length > 0 ? (
            <ChartZoom
              title="Genres and tags"
              note={tagNote}
              large={
                <div className={styles.zoomLarge}>
                  <ol className={styles.tagRank}>{tagRows}</ol>
                </div>
              }
            />
          ) : null
        }
      >
        {stats.tags.length === 0 ? (
          <p className={styles.cardNote}>No tags were available for this range.</p>
        ) : (
          <ol className={styles.tagRank}>{tagRows}</ol>
        )}
      </CollapsibleCard>

      <div className={styles.tables}>
        <TopTable
          title={isYear ? 'Top artists of the year' : 'Top artists'}
          rows={stats.topArtists}
          kind="artist"
        />
        <TopTable
          title={isYear ? 'Top albums of the year' : 'Top albums'}
          rows={stats.topAlbums}
          kind="album"
        />
        <TopTable
          title={isYear ? 'Top tracks of the year' : 'Top tracks'}
          rows={stats.topTracks}
          kind="track"
        />
      </div>

      <footer className={styles.footer}>
        <StatsNav />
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
