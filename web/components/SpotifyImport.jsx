'use client';

import { useCallback, useEffect, useState } from 'react';

import { readJsonResponse } from '../lib/http-json';
import { buildPayloadFromFiles, encodePayload } from '../lib/spotify-export';

const CARD = {
  border: '1px solid #333',
  borderRadius: '8px',
  padding: '12px',
  background: '#151515',
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
};

const HINT = { color: '#8a8a8a', fontSize: '12px', lineHeight: 1.5, margin: 0 };

const BUTTON = {
  padding: '10px 14px',
  borderRadius: '6px',
  border: '1px solid #333',
  background: '#2a2a2a',
  color: '#ddd',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: '13px',
};

function countLabel(count) {
  return `${Number(count).toLocaleString('en')} plays`;
}

/**
 * Spotify export panel shared by /app, /stats and /wrapped.
 *
 * The ZIP is read and compacted in this browser — Spotify never sees a request
 * from the server — and only the compact history is uploaded, once per run.
 */
export default function SpotifyImport({ onImported, turnstileToken = '' }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [imported, setImported] = useState(null);

  const announce = useCallback(
    (info) => {
      setImported(info);
      onImported?.(info);
    },
    [onImported]
  );

  // A run keeps its import, so reopening the page does not ask for the file again.
  useEffect(() => {
    let active = true;
    fetch('/api/spotify-import')
      .then((response) => readJsonResponse(response))
      .then((parsed) => {
        if (active && parsed.ok && parsed.data?.imported) announce(parsed.data.imported);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [announce]);

  async function upload(event) {
    event.preventDefault();
    if (busy || !files.length) return;

    setBusy(true);
    setStatus({ tone: 'progress', text: 'Reading the export in this browser…' });
    try {
      const { payload, stats } = await buildPayloadFromFiles(files, { label: 'Spotify export' });
      const { body, encoding } = await encodePayload({ ...payload, turnstileToken });

      setStatus({ tone: 'progress', text: `Uploading ${countLabel(stats.kept)}…` });
      const response = await fetch('/api/spotify-import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(encoding ? { 'Content-Encoding': encoding } : {}),
        },
        body,
      });
      const parsed = await readJsonResponse(response);
      if (!parsed.ok || !parsed.data?.ok) {
        setStatus({ tone: 'error', text: parsed.error || parsed.data?.error || 'The import failed.' });
        return;
      }

      announce(parsed.data.imported);
      const skipped = stats.skipped ? `, ${countLabel(stats.skipped)} skipped` : '';
      const truncated = stats.truncated ? ' The oldest plays were dropped to fit the import.' : '';
      setStatus({
        tone: 'success',
        text: `Imported ${countLabel(stats.kept)}${skipped}.${truncated}`,
      });
      setFiles([]);
    } catch (error) {
      setStatus({ tone: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={CARD}>
      <span style={{ fontSize: '13px', fontWeight: 600, color: '#ddd' }}>
        Spotify export
      </span>
      <p style={HINT}>
        Request <strong>Extended streaming history</strong> at Spotify → Account → Privacy → Download
        your data, then pick the ZIP it emails you. It is unpacked here in your browser; only the
        compact history is uploaded.
      </p>

      {imported && (
        <p style={{ ...HINT, color: '#8fd18f' }}>
          History ready: {countLabel(imported.count)}
          {imported.from && imported.to
            ? ` · ${imported.from.slice(0, 10)} → ${imported.to.slice(0, 10)}`
            : ''}
        </p>
      )}

      <input
        type="file"
        accept=".zip,.json,application/zip,application/json"
        multiple
        onChange={(event) => setFiles([...(event.target.files || [])])}
        disabled={busy}
        aria-label="Spotify export files"
        style={{ color: '#aaa', fontSize: '12px' }}
      />

      <button type="button" onClick={upload} disabled={busy || !files.length} style={BUTTON}>
        {busy ? 'Importing…' : imported ? 'Replace the import' : 'Import history'}
      </button>

      {status && (
        <p
          role="status"
          style={{
            ...HINT,
            color: status.tone === 'error' ? '#e08b8b' : status.tone === 'success' ? '#8fd18f' : '#aaa',
          }}
        >
          {status.text}
        </p>
      )}

      <p style={HINT}>
        A stream counts from 30 seconds, like a scrobble. Podcasts are skipped. The file stays in
        this browser&apos;s run on the server until it expires.
      </p>
    </div>
  );
}
