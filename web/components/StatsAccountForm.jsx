'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import ImportNote from './ImportNote';
import SpotifyImport from './SpotifyImport';
import Turnstile from './Turnstile';
import ForgetAccountButton from './ForgetAccountButton';
import { forgetAccount, migrateLegacyAccount, saveAccount } from '../lib/account';
import { fetchStage, formatElapsed } from '../lib/fetch-progress';
import { readJsonResponse } from '../lib/http-json';
import { SOURCE_OPTIONS, isImportSource, normalizeSource, sourceLabel } from '../lib/sources';
import styles from './StatsAccountForm.module.css';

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
  const [source, setSource] = useState(normalizeSource(initialSource));
  const [usernames, setUsernames] = useState({
    listenbrainz: initialSource === 'lastfm' || initialSource === 'librefm' ? '' : initialUsername || '',
    lastfm: initialSource === 'lastfm' ? initialUsername || '' : '',
    librefm: initialSource === 'librefm' ? initialUsername || '' : '',
  });
  const [importedLabel, setImportedLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [hasRememberedAccount, setHasRememberedAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [status, setStatus] = useState(null);
  const [retryAfter, setRetryAfter] = useState(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const importSource = isImportSource(source);
  const username = importSource ? importedLabel : usernames[source];

  function updateUsername(value) {
    setUsernames((current) => ({ ...current, [source]: value }));
  }

  // Prefer the account this browser remembers (shared with /app and /wrapped)
  // over the server-passed one, so the same username is never typed twice.
  useEffect(() => {
    const account = migrateLegacyAccount(window.localStorage);
    if (!account) return;
    setSource(account.source);
    setUsernames({
      listenbrainz: account.usernames.listenbrainz || '',
      lastfm: account.usernames.lastfm || '',
      librefm: account.usernames.librefm || '',
    });
    setHasRememberedAccount(true);
  }, []);

  function forgetRememberedAccount() {
    forgetAccount(window.localStorage);
    setUsernames({ listenbrainz: '', lastfm: '', librefm: '' });
    setApiKey('');
    setHasRememberedAccount(false);
    setStatus(null);
  }

  // A cold year can take a minute; a ticking clock is the difference between
  // "still working" and "the page is broken".
  useEffect(() => {
    if (!busy) return undefined;
    const startedAt = Date.now();
    setElapsedMs(0);
    const id = setInterval(() => setElapsedMs(Date.now() - startedAt), 500);
    return () => clearInterval(id);
  }, [busy]);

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
      if (!importSource && saveAccount(window.localStorage, { source, username: username.trim() })) {
        setHasRememberedAccount(true);
      }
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

  const accountLabel = importSource ? 'Spotify export' : sourceLabel(source);
  const needsKey = source === 'lastfm';

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.sources} role="group" aria-label="Data source">
        {SOURCE_OPTIONS.map((option) => (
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

      {importSource ? (
        <SpotifyImport
          onImported={(info) => setImportedLabel(info?.label || 'Spotify export')}
          turnstileToken={turnstileToken}
        />
      ) : (
        <label className={styles.label}>
          {accountLabel} username
          <input
            className={styles.input}
            type="text"
            value={username}
            onChange={(event) => updateUsername(event.target.value)}
            placeholder="e.g. your_username"
            autoComplete="off"
            spellCheck={false}
            required
          />
        </label>
      )}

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

      <button type="submit" className={styles.submit} disabled={busy || !username?.trim()}>
        {busy ? 'Fetching…' : 'Fetch this period'}
      </button>

      {status && (
        <p
          role="status"
          className={`${styles.status}${status.tone === 'error' ? ` ${styles.statusError}` : ''}${status.tone === 'success' ? ` ${styles.statusSuccess}` : ''}`}
        >
          {status.text}
          {busy ? ` · ${formatElapsed(elapsedMs)}` : ''}
          {retryAfter ? ` Try again in about ${retryAfter}s.` : ''}
        </p>
      )}

      {busy && <p className={styles.hint}>{fetchStage(elapsedMs)}</p>}

      <p className={styles.note}>
        {importSource
          ? 'The import stays in this browser’s run on the server: no Spotify account is connected and no provider is called for your plays.'
          : 'The fetch uses your own account and runs on this server. It is cached for a few hours, so reopening the same period is instant and makes no request.'}
      </p>

      {!importSource && (
        <p className={styles.note}>
          {hasRememberedAccount
            ? 'This browser remembers the source and username for the generator, statistics and yearly wrapped. The API key is never stored.'
            : 'Fetching remembers the source and username in this browser for the generator, statistics and yearly wrapped. The API key is never stored.'}
        </p>
      )}

      {hasRememberedAccount && (
        <ForgetAccountButton onForgot={forgetRememberedAccount} className={styles.forget} />
      )}
    </form>
  );
}
