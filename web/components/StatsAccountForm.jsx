'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import ImportNote from './ImportNote';
import Turnstile from './Turnstile';
import { readJsonResponse } from '../lib/http-json';
import styles from './StatsAccountForm.module.css';

const SOURCES = [
  { id: 'listenbrainz', label: 'ListenBrainz' },
  { id: 'lastfm', label: 'Last.fm (legacy)' },
];

function rangeLabel(range) {
  if (range.from === range.to) return range.from;
  return `${range.from} → ${range.to}`;
}

/**
 * Account form for `/stats`. The statistics page is a peer of `/app` and
 * `/wrapped`, so it validates the visitor's own account and fetches the
 * selected period through `POST /api/stats`; it never uses server credentials.
 */
export default function StatsAccountForm({ range, initialSource = 'listenbrainz', initialUsername = '' }) {
  const router = useRouter();
  const [source, setSource] = useState(initialSource === 'lastfm' ? 'lastfm' : 'listenbrainz');
  const [username, setUsername] = useState(initialUsername || '');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [retryAfter, setRetryAfter] = useState(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  async function submit(event) {
    event.preventDefault();
    if (busy || !username.trim()) return;
    setBusy(true);
    setStatus({ tone: 'progress', text: `Fetching ${rangeLabel(range)}…` });
    setRetryAfter(null);
    try {
      const response = await fetch('/api/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: range.from,
          to: range.to,
          source,
          username: username.trim(),
          apiKey: source === 'lastfm' ? apiKey.trim() : '',
          turnstileToken,
        }),
      });
      const retry = Number.parseInt(response.headers.get('retry-after') || '', 10);
      if (Number.isFinite(retry) && retry > 0) setRetryAfter(retry);

      const parsed = await readJsonResponse(response);
      if (!parsed.ok) {
        setStatus({ tone: 'error', text: parsed.error });
        return;
      }
      const data = parsed.data;
      if (!response.ok || !data.ok) {
        setStatus({
          tone: 'error',
          text: data.error || `The fetch failed (HTTP ${response.status}).`,
        });
        setTurnstileReset((value) => value + 1);
        return;
      }

      const plays = data.stats?.totals?.scrobbles || 0;
      setStatus({
        tone: 'success',
        text: data.cached
          ? `Using the cached ${rangeLabel(range)} view — ${plays} plays.`
          : `Fetched ${rangeLabel(range)} — ${plays} plays.`,
      });
      router.refresh();
    } catch (error) {
      setStatus({ tone: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  const sourceLabel = source === 'lastfm' ? 'Last.fm' : 'ListenBrainz';
  const needsKey = source === 'lastfm';

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.sources} role="group" aria-label="Data source">
        {SOURCES.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`${styles.source}${source === option.id ? ` ${styles.sourceActive}` : ''}`}
            aria-pressed={source === option.id}
            onClick={() => {
              setSource(option.id);
              setStatus(null);
              setRetryAfter(null);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      <ImportNote />

      <label className={styles.label}>
        {sourceLabel} username
        <input
          className={styles.input}
          type="text"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="e.g. your_username"
          autoComplete="off"
          spellCheck={false}
          required
        />
      </label>

      {needsKey && (
        <label className={styles.label}>
          API key
          <span className={styles.keyRow}>
            <input
              className={styles.input}
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              required
            />
            <button
              type="button"
              className={styles.keyToggle}
              onClick={() => setShowApiKey((value) => !value)}
              aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
              aria-pressed={showApiKey}
            >
              {showApiKey ? 'Hide' : 'Show'}
            </button>
          </span>
          <span className={styles.hint}>
            A Last.fm API key now needs Last.fm Pro. ListenBrainz needs only a username.
          </span>
        </label>
      )}

      <Turnstile onToken={setTurnstileToken} resetKey={turnstileReset} />

      <button type="submit" className={styles.submit} disabled={busy || !username.trim()}>
        {busy ? 'Fetching…' : 'Fetch this period'}
      </button>

      {status && (
        <p
          role="status"
          className={`${styles.status}${status.tone === 'error' ? ` ${styles.statusError}` : ''}${status.tone === 'success' ? ` ${styles.statusSuccess}` : ''}`}
        >
          {status.text}
          {retryAfter ? ` Try again in about ${retryAfter}s.` : ''}
        </p>
      )}

      <p className={styles.note}>
        The fetch uses your own account and runs on this server. It is cached for a few hours, so
        reopening the same period is instant and makes no request.
      </p>
    </form>
  );
}
