'use client';

import { useState } from 'react';

import styles from './StatsExport.module.css';

const TABLES = [
  { id: 'topArtists', label: 'Top artists' },
  { id: 'topAlbums', label: 'Top albums' },
  { id: 'topTracks', label: 'Top tracks' },
  { id: 'days', label: 'Plays per day' },
  { id: 'months', label: 'Plays per month' },
];

const CHARTS = [
  { id: 'hours', label: 'Plays by hour' },
  { id: 'weekdays', label: 'Plays by weekday' },
  { id: 'heatmap', label: 'Plays per day' },
  { id: 'matrix', label: 'Hour by weekday' },
  { id: 'genres', label: 'Genres' },
  { id: 'months', label: 'Plays by month' },
  { id: 'cumulative', label: 'Cumulative plays' },
];

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * CSV/SVG downloads, a client-side SVG→PNG conversion (no dependency) and the
 * shareable link to the current period. The data comes from the run-scoped
 * stats cache through `/api/stats-export`, so no account is sent again.
 */
export default function StatsExport({ range }) {
  const [table, setTable] = useState('topArtists');
  const [chart, setChart] = useState('hours');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  const query = `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
  const tableUrl = `/api/stats-export?kind=table&name=${encodeURIComponent(table)}&${query}`;
  const chartUrl = `/api/stats-export?kind=chart&chart=${encodeURIComponent(chart)}&${query}`;
  const filename = `story-report-${range.from}_${range.to}`;

  async function downloadPng() {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch(chartUrl);
      if (!response.ok) throw new Error(await response.text());
      const svg = await response.text();
      const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('Could not read the chart.'));
        image.src = svgUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1440;
      canvas.height = 640;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(svgUrl);
      const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw new Error('Could not create the PNG.');
      downloadBlob(png, `${filename}-${chart}.png`);
      setStatus('PNG downloaded');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    setStatus(null);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus('Link copied');
    } catch {
      setStatus('Could not copy the link — copy it from the address bar.');
    }
  }

  return (
    <section className={styles.export} aria-label="Export statistics">
      <div className={styles.group}>
        <label className={styles.label}>
          Table
          <select className={styles.select} value={table} onChange={(event) => setTable(event.target.value)}>
            {TABLES.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <a className={styles.button} href={tableUrl} download>
          CSV
        </a>
      </div>

      <div className={styles.group}>
        <label className={styles.label}>
          Chart
          <select className={styles.select} value={chart} onChange={(event) => setChart(event.target.value)}>
            {CHARTS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <a className={styles.button} href={chartUrl} download={`${filename}-${chart}.svg`}>
          SVG
        </a>
        <button type="button" className={styles.button} onClick={downloadPng} disabled={busy}>
          {busy ? 'Working…' : 'PNG'}
        </button>
      </div>

      <button type="button" className={styles.button} onClick={copyLink}>
        Copy link
      </button>

      {status && (
        <p role="status" className={styles.status}>
          {status}
        </p>
      )}
    </section>
  );
}
