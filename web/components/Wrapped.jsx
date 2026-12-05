'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import ImportNote from './ImportNote';
import ForgetAccountButton from './ForgetAccountButton';
import SlideGallery from './SlideGallery';
import SpotifyImport from './SpotifyImport';
import ColorField from './ColorField';
import { migrateLegacyAccount, forgetAccount, saveAccount } from '../lib/account';
import { readJsonResponse } from '../lib/http-json';
import { paletteFromBlob } from '../lib/palette-image';
import { SOURCE_OPTIONS, isImportSource, sourceLabel as sourceName } from '../lib/sources';
import {
  WRAPPED_DEFAULT_ACCENT,
  readWrappedAccent,
  saveWrappedAccent,
  wrappedYearHref,
} from '../lib/wrapped';

const yearSelectStyle = {
  background: '#1b1b1b',
  color: '#ececec',
  border: '1px solid #3a3a3a',
  borderRadius: '8px',
  padding: '8px 10px',
  fontSize: '14px',
};

const inputStyle = { ...yearSelectStyle, width: '100%' };

const buttonStyle = {
  background: '#e8d5a3',
  color: '#101010',
  border: '1px solid #e8d5a3',
  borderRadius: '10px',
  padding: '11px 16px',
  fontSize: '14px',
  fontWeight: 600,
  cursor: 'pointer',
};

const linkButtonStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  background: 'transparent',
  color: '#e8d5a3',
  border: '1px solid #3a3a3a',
  borderRadius: '8px',
  padding: '7px 12px',
  fontSize: '13px',
  textDecoration: 'none',
};

// The deck order is fixed by lib/wrapped-template.js; the labels only describe
// the slides the server already wrote, so a mismatch can never hide a file.
const SLIDE_LABELS = [
  'Cover',
  'Year in numbers',
  'Monthly summary',
  'Top artists',
  'Top albums',
  'Top tracks',
  'Discovery',
  'Genres',
  'Months',
  'Listening clock',
  'Records',
  'Closing card',
];

function slideLabel(slide) {
  const index = Number(slide.match(/\d+/)?.[0] || 1) - 1;
  return SLIDE_LABELS[index] || `Slide ${index + 1}`;
}

export default function Wrapped({ initialYear, years, slides, statsHref = null, presetImages = null }) {
  const router = useRouter();
  const [year, setYear] = useState(initialYear);
  const [source, setSource] = useState('listenbrainz');
  const [usernames, setUsernames] = useState({ listenbrainz: '', lastfm: '', librefm: '' });
  const [importedLabel, setImportedLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [hasRememberedAccount, setHasRememberedAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [openSlide, setOpenSlide] = useState(null);
  const [accent, setAccent] = useState(WRAPPED_DEFAULT_ACCENT);
  const [presetStatus, setPresetStatus] = useState(null);

  const importSource = isImportSource(source);
  const username = importSource ? importedLabel : usernames[source];
  const accountLabel = importSource ? 'Spotify export' : sourceName(source);

  function updateUsername(value) {
    setUsernames((current) => ({ ...current, [source]: value }));
  }

  function updateAccent(value) {
    setAccent(value);
    saveWrappedAccent(window.localStorage, value);
  }

  // The stored accent is applied after mount, so the server HTML and the first
  // client render agree on the default.
  useEffect(() => {
    setAccent(readWrappedAccent(window.localStorage));
  }, []);

  // The account comes from the entry shared with /app and /stats, so switching
  // modules never asks for the same username twice.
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
  }

  // The URL drives the server-resolved year (and therefore the slides), so the
  // select follows it when the visitor navigates back or follows a shared link.
  useEffect(() => {
    setYear(initialYear);
  }, [initialYear]);

  function selectYear(nextYear) {
    setYear(nextYear);
    router.replace(wrappedYearHref(nextYear), { scroll: false });
  }

  // Preset the accent from the deck's own artwork. The image comes through the
  // cookie-scoped wrapped-file route, so no other run can be read.
  async function applyWrappedPreset(type) {
    const name = presetImages?.[type];
    const labels = { artist: 'top artist', album: 'top album', track: 'top track' };
    if (!name) return;
    setPresetStatus({ tone: 'progress', text: `Extracting colours from the ${labels[type]} artwork…` });
    try {
      const response = await fetch(
        `/api/wrapped-file?year=${year}&name=${encodeURIComponent(name)}`
      );
      if (!response.ok) throw new Error('Could not load that artwork');
      const { accent: nextAccent } = await paletteFromBlob(await response.blob());
      updateAccent(nextAccent);
      setPresetStatus({ tone: 'success', text: 'Accent set from the artwork — render to apply it' });
      setTimeout(() => setPresetStatus(null), 4000);
    } catch (error) {
      setPresetStatus({ tone: 'error', text: error.message });
    }
  }

  async function generate(event) {
    event.preventDefault();
    if (busy || !username?.trim()) return;
    const renderYear = year;
    setBusy(true);
    setStatus({ tone: 'progress', text: `Rendering ${renderYear}… This can take a minute.` });
    try {
      const response = await fetch('/api/wrapped', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: renderYear,
          source,
          username: username.trim(),
          apiKey: source === 'lastfm' ? apiKey.trim() : '',
          ...(/^#[0-9a-fA-F]{6}$/.test(accent) ? { accent } : {}),
        }),
      });
      const parsed = await readJsonResponse(response);
      if (!parsed.ok) {
        setStatus({ tone: 'error', text: parsed.error });
        return;
      }
      const data = parsed.data;
      if (!response.ok || !data.ok) {
        setStatus({
          tone: 'error',
          text: data.error || `The render failed (HTTP ${response.status}).`,
        });
        return;
      }
      setStatus({ tone: 'success', text: `${renderYear} is ready — ${data.slides} slides.` });
      if (!importSource && saveAccount(window.localStorage, { source, username: username.trim() })) {
        setHasRememberedAccount(true);
      }
      // The slide list is resolved on the server from the URL, so the freshly
      // rendered year must become the URL's year before the deck can appear.
      if (renderYear === initialYear) {
        router.refresh();
      } else {
        router.replace(wrappedYearHref(renderYear), { scroll: false });
      }
    } catch (error) {
      setStatus({ tone: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  // The `slides` prop always belongs to the year the server resolved from the
  // URL, so it is only safe to show once the select agrees with that year.
  const hasSlides = slides.length > 0 && year === initialYear;

  // Downloads are separate navigations, so they are staggered: browsers block a
  // burst of programmatic clicks from a single user gesture.
  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '40px 20px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <a
          href="/"
          aria-label="Back to story.report"
          style={{ color: '#8a8a8a', fontSize: '13px', textDecoration: 'none' }}
        >
          ← Back to story.report
        </a>
        <a href="/app" style={{ ...linkButtonStyle, padding: '5px 10px' }}>
          Story generator
        </a>
      </div>
      <h1 style={{ fontSize: 'clamp(28px, 5vw, 42px)', margin: '16px 0 8px' }}>
        Yearly wrapped
      </h1>
      <p style={{ color: '#bdb7ab', maxWidth: '640px', lineHeight: 1.6, margin: '0 0 24px' }}>
        A deck of twelve 1080×1920 slides for a whole year: a cover collage of your top artists, a
        year in numbers, the default monthly report drawn for the whole year, artists with a share
        map, albums and tracks with their artwork, discovery picks, genres, month by month, your
        listening clock with a day-by-day heatmap, the year&apos;s records and a closing card made to
        stand alone. Export the PDF or post the PNGs as a carousel.
      </p>

      <form
        onSubmit={generate}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          maxWidth: '420px',
          marginBottom: '32px',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#bdb7ab' }}>
          Year
          <select
            value={year}
            onChange={(event) => selectYear(Number(event.target.value))}
            style={yearSelectStyle}
          >
            {years.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: 'flex', gap: '8px' }}>
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setSource(option.id)}
              aria-pressed={source === option.id}
              style={{
                ...yearSelectStyle,
                flex: 1,
                cursor: 'pointer',
                background: source === option.id ? '#e8d5a3' : '#2a2a2a',
                color: source === option.id ? '#101010' : '#ddd',
                border: `1px solid ${source === option.id ? '#e8d5a3' : '#333'}`,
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
          />
        ) : (
          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#bdb7ab' }}>
            {accountLabel} username
            <input
              type="text"
              value={username}
              onChange={(event) => updateUsername(event.target.value)}
              placeholder="e.g. your_username"
              autoComplete="off"
              style={inputStyle}
            />
          </label>
        )}

        {source === 'lastfm' && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#bdb7ab' }}>
            API key
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              style={inputStyle}
            />
          </label>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ColorField label="Accent Color" value={accent} onChange={updateAccent} />
          {presetImages && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', color: '#8a8a8a' }}>
                Presets from this year&apos;s artwork
              </span>
              {[
                ['artist', 'Top artist'],
                ['album', 'Top album'],
                ['track', 'Top track'],
              ].map(([type, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => applyWrappedPreset(type)}
                  disabled={busy || !presetImages[type]}
                  style={{ ...linkButtonStyle, fontSize: '12px', padding: '6px 10px' }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {presetStatus && (
            <p
              role="status"
              style={{
                margin: 0,
                fontSize: '12px',
                color:
                  presetStatus.tone === 'error'
                    ? '#ff9b9b'
                    : presetStatus.tone === 'success'
                      ? '#9be8b3'
                      : '#8a8a8a',
              }}
            >
              {presetStatus.text}
            </p>
          )}
        </div>

        <button type="submit" style={buttonStyle} disabled={busy || !username?.trim()}>
          {busy ? 'Rendering…' : `Render ${year}`}
        </button>

        {status && (
          <p
            role="status"
            style={{
              margin: 0,
              fontSize: '13px',
              color: status.tone === 'error' ? '#ff9b9b' : status.tone === 'success' ? '#9be8b3' : '#8a8a8a',
            }}
          >
            {status.text}
          </p>
        )}
        <p style={{ margin: 0, fontSize: '12px', color: '#6f6f79', lineHeight: 1.5 }}>
          Cached per browser and year: switching between years that were already rendered does not
          fetch again until the retention window clears them.
        </p>
        <p style={{ margin: 0, fontSize: '12px', color: '#6f6f79', lineHeight: 1.5 }}>
          {importSource
            ? 'The import stays in this browser’s run on the server: no Spotify account is connected and no provider is called for your plays.'
            : hasRememberedAccount
              ? 'This browser remembers the source and username for the generator, statistics and yearly wrapped. The API key is never stored.'
              : 'Rendering remembers the source and username in this browser for the generator, statistics and yearly wrapped. The API key is never stored.'}
        </p>
        {hasRememberedAccount && !importSource && (
          <ForgetAccountButton
            onForgot={forgetRememberedAccount}
            style={{
              alignSelf: 'flex-start',
              background: 'transparent',
              border: 'none',
              padding: 0,
              color: '#6f6f79',
              fontSize: '12px',
              textDecoration: 'underline',
              cursor: 'pointer',
            }}
          />
        )}
      </form>

      {hasSlides ? (
        <section aria-label={`${year} slides`} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <a
              href={`/api/wrapped-file?year=${year}&name=report.pdf`}
              style={linkButtonStyle}
              target="_blank"
              rel="noopener noreferrer"
            >
              Download PDF
            </a>
            <a
              href={`/api/wrapped-zip?year=${year}`}
              download={`story-report-${year}.zip`}
              style={linkButtonStyle}
            >
              Download all
            </a>
            {statsHref && (
              <Link href={statsHref} style={linkButtonStyle}>
                Open in Stats
              </Link>
            )}
            {slides.map((slide) => (
              <a
                key={slide}
                href={`/api/wrapped-file?year=${year}&name=${slide}`}
                download={`story-report-${year}-${slide}`}
                style={linkButtonStyle}
              >
                {slideLabel(slide)}
              </a>
            ))}
          </div>
          <p style={{ margin: 0, color: '#8a8a8a', fontSize: '13px' }}>
            Click any slide to view it full size and browse the deck with the arrow keys.
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
              gap: '12px',
            }}
          >
            {slides.map((slide, index) => (
              <button
                key={slide}
                type="button"
                onClick={() => setOpenSlide(index)}
                aria-haspopup="dialog"
                aria-label={`View slide ${index + 1}: ${slideLabel(slide)} full size`}
                style={{
                  padding: 0,
                  border: '1px solid #2a2a2a',
                  borderRadius: '10px',
                  background: 'transparent',
                  cursor: 'zoom-in',
                  lineHeight: 0,
                  overflow: 'hidden',
                }}
              >
                <img
                  src={`/api/wrapped-file?year=${year}&name=${slide}`}
                  alt={`${slideLabel(slide)} slide of the ${year} yearly wrapped deck`}
                  width="1080"
                  height="1920"
                  loading="lazy"
                  style={{ width: '100%', height: 'auto', display: 'block' }}
                />
              </button>
            ))}
          </div>
          <SlideGallery
            year={year}
            slides={slides}
            labels={slides.map(slideLabel)}
            openIndex={openSlide}
            onClose={() => setOpenSlide(null)}
          />
        </section>
      ) : (
        <p style={{ color: '#8a8a8a' }}>
          No {year} deck in this browser yet. Render it above.
        </p>
      )}
    </div>
  );
}
