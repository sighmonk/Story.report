/**
 * CSV and SVG exports for the cached statistics view.
 *
 * Pure string builders: the route only resolves the cache entry and sets the
 * response headers, and the tests can assert the exact table and chart output.
 */

const ACCENT = '#e8d5a3';
const MUTED = '#8a8a8a';
const TEXT = '#ececec';
const GRID = '#2a2a2a';

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns, rows) {
  const header = columns.join(',');
  const body = rows.map((row) => columns.map((column) => csvCell(row[column])).join(','));
  return `${[header, ...body].join('\n')}\n`;
}

export function sharePercent(value) {
  const percent = (Number(value) || 0) * 100;
  return percent <= 0 ? '0' : percent.toFixed(percent < 10 ? 1 : 0);
}

export function statsTableCsv(stats, name) {
  const rows = Array.isArray(stats?.[name]) ? stats[name] : [];
  if (name === 'days' || name === 'perDay') {
    return toCsv(
      ['date', 'plays'],
      rows.map((day) => ({ date: day.date, plays: day.count }))
    );
  }
  if (name === 'months') {
    return toCsv(
      ['month', 'plays'],
      rows.map((month) => ({ month: month.label || month.month, plays: month.count || month.plays }))
    );
  }
  const columns = ['rank', 'name', 'artist', 'plays', 'share_percent'];
  return toCsv(
    columns,
    rows.map((row) => ({
      rank: row.rank,
      name: row.name,
      artist: row.artist || '',
      plays: row.playcount,
      share_percent: sharePercent(row.share),
    }))
  );
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function barChart({ title, description, rows, labelEvery = 1 }) {
  const width = 720;
  const height = 320;
  const left = 40;
  const right = 16;
  const top = 44;
  const bottom = 36;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const max = Math.max(1, ...rows.map((row) => row.value));
  const slot = plotWidth / Math.max(1, rows.length);
  const barWidth = Math.max(4, slot * 0.62);

  const bars = rows
    .map((row, index) => {
      const barHeight = row.value ? Math.max(2, Math.round((row.value / max) * plotHeight)) : 1;
      const x = left + slot * index + (slot - barWidth) / 2;
      const y = top + plotHeight - barHeight;
      return `<rect x="${x.toFixed(1)}" y="${y}" width="${barWidth.toFixed(1)}" height="${barHeight}" rx="3" fill="${row.value ? ACCENT : GRID}"><title>${escapeXml(row.label)}: ${row.value}</title></rect>`;
    })
    .join('');

  const labels = rows
    .map((row, index) => {
      if (index % labelEvery !== 0) return '';
      const x = left + slot * index + slot / 2;
      return `<text x="${x.toFixed(1)}" y="${height - 14}" text-anchor="middle" font-size="12" fill="${MUTED}">${escapeXml(row.label)}</text>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">${escapeXml(title)}</title>
<desc id="desc">${escapeXml(description)}</desc>
<rect width="${width}" height="${height}" fill="transparent"/>
<line x1="${left}" y1="${top + plotHeight}" x2="${width - right}" y2="${top + plotHeight}" stroke="${GRID}" stroke-width="1"/>
${bars}
${labels}
</svg>`;
}

function cumulativeChart({ points, title, description }) {
  const width = 720;
  const height = 320;
  const left = 40;
  const right = 16;
  const top = 44;
  const bottom = 36;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const max = Math.max(1, ...points.map((point) => point.cumulative));
  const coordinates = points.map((point, index) => {
    const x = left + (points.length === 1 ? plotWidth / 2 : (plotWidth * index) / (points.length - 1));
    const y = top + plotHeight - (point.cumulative / max) * plotHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const path = coordinates.length ? `M${coordinates.join('L')}` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">${escapeXml(title)}</title>
<desc id="desc">${escapeXml(description)}</desc>
<rect width="${width}" height="${height}" fill="transparent"/>
<line x1="${left}" y1="${top + plotHeight}" x2="${width - right}" y2="${top + plotHeight}" stroke="${GRID}" stroke-width="1"/>
<path d="${path}" fill="none" stroke="${ACCENT}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
<text x="${left}" y="${height - 14}" font-size="12" fill="${MUTED}">${escapeXml(points[0]?.date || '')}</text>
<text x="${width - right}" y="${height - 14}" text-anchor="end" font-size="12" fill="${MUTED}">${escapeXml(points[points.length - 1]?.date || '')}</text>
<text x="${right}" y="24" text-anchor="end" font-size="12" fill="${MUTED}">${max} plays</text>
</svg>`;
}

function matrixChart(matrix) {
  const width = 720;
  const height = 300;
  const left = 52;
  const top = 44;
  const right = 16;
  const bottom = 28;
  const cellWidth = (width - left - right) / 24;
  const cellHeight = (height - top - bottom) / 7;
  const rows = new Map((matrix.rows || []).map((row, index) => [row.weekday, index]));

  const cells = (matrix.cells || [])
    .map((cell) => {
      const row = rows.get(cell.weekday);
      if (row === undefined) return '';
      const x = left + cell.hour * cellWidth;
      const y = top + row * cellHeight;
      const alpha = cell.level ? 0.14 + cell.level * 0.18 : 0.04;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(cellWidth - 2).toFixed(1)}" height="${(cellHeight - 2).toFixed(1)}" rx="2" fill="rgba(232,213,163,${alpha.toFixed(2)})"><title>${escapeXml(matrix.rows[row].label)} ${String(cell.hour).padStart(2, '0')}:00 — ${cell.count} plays</title></rect>`;
    })
    .join('');

  const days = (matrix.rows || [])
    .map((row, index) => `<text x="${left - 8}" y="${(top + index * cellHeight + cellHeight / 2 + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${MUTED}">${escapeXml(row.short)}</text>`)
    .join('');
  const hours = [0, 6, 12, 18, 23]
    .map((hour) => `<text x="${(left + hour * cellWidth + cellWidth / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" fill="${MUTED}">${String(hour).padStart(2, '0')}</text>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">Hour by weekday</title>
<desc id="desc">Plays per hour and weekday, Monday first, local time.</desc>
${cells}${days}${hours}
</svg>`;
}

function genreChart(tags) {
  const items = (tags || []).slice(0, 10);
  const width = 720;
  const rowHeight = 28;
  const height = Math.max(120, 48 + items.length * rowHeight);
  const left = 170;
  const right = 48;
  const max = Math.max(1, ...items.map((tag) => tag.count));
  const rows = items
    .map((tag, index) => {
      const y = 32 + index * rowHeight;
      const barWidth = ((width - left - right) * tag.count) / max;
      return `<text x="${left - 10}" y="${y + 14}" text-anchor="end" font-size="12" fill="${TEXT}">${escapeXml(tag.name)}</text>
<rect x="${left}" y="${y + 2}" width="${Math.max(2, barWidth).toFixed(1)}" height="16" rx="4" fill="${ACCENT}"><title>${escapeXml(tag.name)}: ${tag.count}</title></rect>
<text x="${width - right + 8}" y="${y + 14}" font-size="12" fill="${MUTED}">${tag.count}</text>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">Genres</title>
<desc id="desc">Genres weighted by the playcount of the artists they describe.</desc>
${rows}
</svg>`;
}

function dayHeatmapChart(perDay) {
  const days = perDay || [];
  if (days.length === 0) return null;
  const width = 720;
  const cell = 12;
  const gap = 2;
  const columns = 7;
  const rows = Math.ceil(days.length / columns);
  const height = Math.max(120, 44 + rows * (cell + gap));
  const peak = Math.max(1, ...days.map((day) => day.count));
  const gridWidth = columns * (cell + gap) - gap;
  const offsetX = Math.round((width - gridWidth) / 2);
  const cells = days
    .map((day, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const level = day.count ? Math.ceil((day.count / peak) * 4) : 0;
      const alpha = level ? 0.16 + level * 0.18 : 0.04;
      return `<rect x="${offsetX + column * (cell + gap)}" y="${32 + row * (cell + gap)}" width="${cell}" height="${cell}" rx="2" fill="rgba(232,213,163,${alpha.toFixed(2)})"><title>${escapeXml(day.date)} — ${day.count} plays</title></rect>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">Plays per day</title>
<desc id="desc">Calendar heatmap of plays per day in the selected range.</desc>
${cells}
</svg>`;
}

export function statsChartSvg(stats, year, chart) {
  if (chart === 'matrix') return matrixChart(stats.hourWeekday || { rows: [], cells: [] });
  if (chart === 'genres') return genreChart(stats.tagBars || []);
  if (chart === 'heatmap') return dayHeatmapChart(stats.perDay);
  if (chart === 'hours') {
    return barChart({
      title: 'Plays by hour',
      description: 'Plays per hour of the day, local time.',
      rows: (stats.hours || []).map((hour) => ({ label: hour.label, value: hour.count })),
      labelEvery: 3,
    });
  }
  if (chart === 'weekdays') {
    return barChart({
      title: 'Plays by weekday',
      description: 'Plays per weekday, Monday first, local time.',
      rows: (stats.weekdays || []).map((day) => ({ label: day.short, value: day.count })),
    });
  }
  if (chart === 'months') {
    const months = year?.monthly || stats.months || [];
    return barChart({
      title: 'Plays by month',
      description: 'Plays per calendar month in the selected range.',
      rows: months.map((month) => ({ label: month.label || month.month, value: month.count || month.plays || 0 })),
    });
  }
  if (chart === 'cumulative') {
    return cumulativeChart({
      points: stats.cumulative || [],
      title: 'Cumulative plays',
      description: 'Running total of plays across the selected range.',
    });
  }
  return null;
}

export function exportFilename({ name, chart, from, to, extension }) {
  const stem = name || chart || 'stats';
  return `story-report-${stem}-${from}_${to}.${extension}`;
}
