'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { paletteFromUrl } from '../lib/palette-image';
import ColorField from './ColorField';
import MonthPicker from './MonthPicker';
import Tooltip from './Tooltip';
import { lastMonths, monthsToRange, rangeToMonths, toggleMonthInMultiSelect, toggleMonthSelection } from '../lib/months';
import { LAYOUT_LIMITS, clearLayout, readLayout, saveLayout } from '../lib/layout';
import { dataSignature } from '../lib/generate';
import { interpretGenerateResponse } from '../lib/generate-response';
import { canStartCheck, isEnterKey } from '../lib/generator-form';
import { readJsonResponse } from '../lib/http-json';
import {
  RENDER_PHASE,
  isBusy,
  parseRetryAfter,
  progressHint,
  reduceRenderPhase,
} from '../lib/render-phase';
import { waitForReportImage } from '../lib/report-image';
import {
  clampReportPage,
  parseReportPages,
  reportPageLabel,
  stepReportPage,
  withReportPage,
} from '../lib/report-pages';
import RenderProgress from './RenderProgress';
import MiniPreview from './MiniPreview';
import ImportNote from './ImportNote';
import SpotifyImport from './SpotifyImport';
import SiteFooter from './SiteFooter';
import Turnstile from './Turnstile';
import ForgetAccountButton from './ForgetAccountButton';
import { forgetAccount, migrateLegacyAccount, saveAccount } from '../lib/account';
import { SOURCE_OPTIONS, isImportSource, sourceLabel as sourceName } from '../lib/sources';
import {
  buildNativeSharePayload,
  buildShareText,
  buildXIntentUrl,
  reportDownloadUrl,
  reportFilename,
} from '../lib/share';
import {
  Alert,
  Chart,
  Check,
  Close,
  Copy,
  Disc,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Instagram,
  Mic,
  Music,
  Refresh,
  Search,
  Share,
  Spinner,
  X,
} from './icons';

// Consecutive queue (`429`) retries before the panel leaves the retry to the
// visitor. A full queue is temporary, so the newest settings deserve a few
// automatic attempts.
const MAX_QUEUE_RETRIES = 3;

// Status messages carry the tone that an emoji used to encode, so a status line
// renders as "stroke icon + text" in the same colours as before.
const STATUS_TONES = {
  success: { color: '#a8d5ba', icon: Check },
  error: { color: '#ff6b6b', icon: Alert },
  progress: { color: '#ffd700', icon: Spinner },
};

function statusMessage(tone, text) {
  return { tone, text };
}

// Renders { tone, text } (or nothing). The icon is sized in em, so it follows
// whatever font size the surrounding panel sets.
function StatusLine({ message, style }) {
  if (!message) return null;
  const { color, icon: Glyph } = STATUS_TONES[message.tone] || STATUS_TONES.progress;
  return (
    <div
      role="status"
      style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', ...style, color }}
    >
      <Glyph size="1.1em" style={{ marginTop: '0.15em' }} />
      <span>{message.text}</span>
    </div>
  );
}

// Expanded font catalog (grouped). Values are real Windows/system font names
// passed straight to the generator; Typst falls back to Segoe UI if missing.
//
// The "Google Fonts" group is bundled on disk via `scripts/fetch-fonts.js`
// (npm run fonts) and passed to Typst with --font-path, so these families work
// even on a server that has only a handful of system fonts installed.
const FONT_GROUPS = [
  {
    label: 'Google Fonts (bundled)',
    options: [
      { value: 'Roboto', label: 'Roboto' },
      { value: 'Open Sans', label: 'Open Sans' },
      { value: 'Lato', label: 'Lato' },
      { value: 'Montserrat', label: 'Montserrat' },
      { value: 'Poppins', label: 'Poppins' },
      { value: 'Inter', label: 'Inter' },
      { value: 'Nunito', label: 'Nunito' },
      { value: 'Raleway', label: 'Raleway' },
      { value: 'Work Sans', label: 'Work Sans' },
      { value: 'Playfair Display', label: 'Playfair Display' },
      { value: 'Merriweather', label: 'Merriweather' },
      { value: 'Lora', label: 'Lora' },
      { value: 'Source Serif 4', label: 'Source Serif 4' },
      { value: 'JetBrains Mono', label: 'JetBrains Mono' },
      { value: 'Fira Code', label: 'Fira Code' },
      { value: 'Roboto Mono', label: 'Roboto Mono' },
      { value: 'Source Code Pro', label: 'Source Code Pro' },
      { value: 'IBM Plex Mono', label: 'IBM Plex Mono' },
      { value: 'Bebas Neue', label: 'Bebas Neue' },
      { value: 'Lobster', label: 'Lobster' },
      { value: 'Pacifico', label: 'Pacifico' },
      { value: 'Anton', label: 'Anton' },
    ],
  },
  {
    label: 'Presets',
    options: [
      { value: 'mono', label: 'Mono preset' },
      { value: 'serif', label: 'Serif preset' },
    ],
  },
  {
    label: 'Sans-serif',
    options: [
      { value: 'Segoe UI', label: 'Segoe UI' },
      { value: 'Arial', label: 'Arial' },
      { value: 'Calibri', label: 'Calibri' },
      { value: 'Tahoma', label: 'Tahoma' },
      { value: 'Verdana', label: 'Verdana' },
      { value: 'Trebuchet MS', label: 'Trebuchet MS' },
      { value: 'Franklin Gothic Medium', label: 'Franklin Gothic Medium' },
      { value: 'Franklin Gothic', label: 'Franklin Gothic' },
      { value: 'Century Gothic', label: 'Century Gothic' },
      { value: 'Candara', label: 'Candara' },
      { value: 'Corbel', label: 'Corbel' },
      { value: 'Bahnschrift', label: 'Bahnschrift' },
      { value: 'Segoe UI Light', label: 'Segoe UI Light' },
      { value: 'Segoe UI Semibold', label: 'Segoe UI Semibold' },
      { value: 'Lucida Sans Unicode', label: 'Lucida Sans Unicode' },
      { value: 'Gill Sans MT', label: 'Gill Sans MT' },
      { value: 'Microsoft Sans Serif', label: 'Microsoft Sans Serif' },
    ],
  },
  {
    label: 'Serif',
    options: [
      { value: 'Georgia', label: 'Georgia' },
      { value: 'Times New Roman', label: 'Times New Roman' },
      { value: 'Cambria', label: 'Cambria' },
      { value: 'Garamond', label: 'Garamond' },
      { value: 'Book Antiqua', label: 'Book Antiqua' },
      { value: 'Palatino Linotype', label: 'Palatino Linotype' },
      { value: 'Constantia', label: 'Constantia' },
      { value: 'Rockwell', label: 'Rockwell' },
      { value: 'Goudy Old Style', label: 'Goudy Old Style' },
      { value: 'Bodoni MT', label: 'Bodoni MT' },
      { value: 'Perpetua', label: 'Perpetua' },
      { value: 'Bookman Old Style', label: 'Bookman Old Style' },
    ],
  },
  {
    label: 'Monospace',
    options: [
      { value: 'Consolas', label: 'Consolas' },
      { value: 'Courier New', label: 'Courier New' },
      { value: 'Lucida Console', label: 'Lucida Console' },
      { value: 'DejaVu Sans Mono', label: 'DejaVu Sans Mono' },
      { value: 'Ubuntu Mono', label: 'Ubuntu Mono' },
      { value: 'Cascadia Mono', label: 'Cascadia Mono' },
      { value: 'Cascadia Code', label: 'Cascadia Code' },
    ],
  },
  {
    label: 'Display / Decorative',
    options: [
      { value: 'Segoe Print', label: 'Segoe Print' },
      { value: 'Segoe Script', label: 'Segoe Script' },
      { value: 'Comic Sans MS', label: 'Comic Sans MS' },
      { value: 'Brush Script MT', label: 'Brush Script MT' },
      { value: 'Ink Free', label: 'Ink Free' },
      { value: 'Chiller', label: 'Chiller' },
    ],
  },
];

// Google Fonts webfonts used to render the bundled family names *in their own
// typeface* inside the <select>. The bundled TTFs in fonts/ are only visible to
// Typst (server-side); the browser needs the webfont versions for the preview.
const GOOGLE_FONT_FAMILIES = (FONT_GROUPS.find((g) => g.label === 'Google Fonts (bundled)')?.options || []).map(
  (opt) => opt.value
);
const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?' +
  GOOGLE_FONT_FAMILIES.map((family) => `family=${family.replace(/ /g, '+')}`).join('&') +
  '&display=swap';

// ListenBrainz is the default: it is free and needs no API key. The list and
// the notes live in web/lib/sources.js so all three pages agree.

// CSS fallback stack used only to preview a font in the <select>.
function fontPreviewFamily(fontName) {
  if (fontName === 'mono') return 'Consolas, monospace';
  if (fontName === 'serif') return 'Georgia, serif';
  return `'${fontName}', sans-serif`;
}

// A catalog font is usable if Typst reports it (exact face or family prefix).
function isTypstFontAvailable(fontValue, typstFaces) {
  if (fontValue === 'mono' || fontValue === 'serif') return true;
  const v = fontValue.toLowerCase();
  return typstFaces.some((face) => {
    const f = face.toLowerCase();
    return f === v || f.startsWith(`${v} `);
  });
}

// Preferred default font, in order. Falls back to the first available one so
// the app still looks right on servers without Segoe UI.
const DEFAULT_FONT_PREFERENCE = ['Segoe UI', 'Roboto', 'Open Sans', 'Lato', 'Inter'];

// The documented default look, matching config.js and the landing showcase
// ("Inter, near-black background, cyan accent" on a server with bundled fonts).
const DEFAULT_BG = '#0f0f0f';
const DEFAULT_ACCENT = '#00d9ff';

function pickDefaultFont(typstFaces) {
  for (const font of DEFAULT_FONT_PREFERENCE) {
    if (isTypstFontAvailable(font, typstFaces)) return font;
  }
  const firstCatalogFont = FONT_GROUPS.flatMap((g) => g.options).find((opt) =>
    isTypstFontAvailable(opt.value, typstFaces)
  );
  return firstCatalogFont ? firstCatalogFont.value : 'Segoe UI';
}

export default function Generator({ cachedMonths = [] }) {
  const [font, setFont] = useState('Segoe UI');
  const [fontSecondary, setFontSecondary] = useState('Segoe UI');
  const [useSecondaryFont, setUseSecondaryFont] = useState(false);
  const [customDateRange, setCustomDateRange] = useState(false);
  // Month tiles are built on the client so the server's timezone can never cause
  // a hydration mismatch; the default selection is the previous full month.
  const [monthTiles, setMonthTiles] = useState([]);
  const [monthSelection, setMonthSelection] = useState([]);
  const [monthAnchor, setMonthAnchor] = useState(null);
  // Touch-friendly multi-select: no modifier key needed, a tap toggles a month.
  const [multiSelectMonths, setMultiSelectMonths] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cachedMonthKeys, setCachedMonthKeys] = useState(cachedMonths);
  const [hasRememberedAccount, setHasRememberedAccount] = useState(false);
  const [copyStatus, setCopyStatus] = useState(null);
  // Cloudflare Turnstile token (only used when the instance enables it).
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [bg, setBg] = useState(DEFAULT_BG);
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [footer, setFooter] = useState('Generated by Story.report');
  const [displayName, setDisplayName] = useState('');
  const [mosaicArtistCount, setMosaicArtistCount] = useState(8);
  // Words drawn by the tag cloud; the generator clamps it to 1…30 as well.
  const [wordCloudTagCount, setWordCloudTagCount] = useState(30);
  // Widen the cloud from genres to genres + the provider's non-genre tags (on
  // by default; untick for genres only).
  const [wordCloudIncludeTags, setWordCloudIncludeTags] = useState(true);
  const [enableMosaic, setEnableMosaic] = useState(true);
  const [enableStatistics, setEnableStatistics] = useState(true);
  const [enableTopItems, setEnableTopItems] = useState(true);
  const [enableWordCloud, setEnableWordCloud] = useState(true);
  // Optional modules are off by default, matching the generator flags.
  const [enableBusiestDay, setEnableBusiestDay] = useState(false);
  const [enableRhythm, setEnableRhythm] = useState(false);
  const [enableWeekday, setEnableWeekday] = useState(false);
  const [enableStreak, setEnableStreak] = useState(false);
  const [enableGenreBars, setEnableGenreBars] = useState(false);
  const [enableConcentration, setEnableConcentration] = useState(false);
  const [textColorMode, setTextColorMode] = useState('auto');
  const [timeUnits, setTimeUnits] = useState('auto');
  // Data source and per-source account. ListenBrainz needs a username only;
  // Last.fm needs a username plus a Pro-backed API key.
  const [source, setSource] = useState('listenbrainz');
  const [usernames, setUsernames] = useState({ listenbrainz: '', lastfm: '', librefm: '' });
  const [importedLabel, setImportedLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [credState, setCredState] = useState('idle'); // idle | checking | ok | error
  const [credStatus, setCredStatus] = useState('');
  const [typstFaces, setTypstFaces] = useState(null); // null = not checked yet
  // True when the instance allows writing fonts into fonts/ (operator switch).
  const [canDownloadFonts, setCanDownloadFonts] = useState(false);
  const [fontFetching, setFontFetching] = useState(false);
  const [fontFetchStatus, setFontFetchStatus] = useState(null);
  const [status, setStatus] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [imageVersion, setImageVersion] = useState(0);
  // A report can need more than one page; `page` is the page in view and every
  // preview action (copy, download, share) uses it.
  const [pageCount, setPageCount] = useState(1);
  const [page, setPage] = useState(1);
  // Set when the period or account changes: the current preview was rendered
  // from other data, and a provider fetch only starts when the visitor confirms.
  const [pendingDataChange, setPendingDataChange] = useState(false);
  // True while a newer option change is waiting for the running render, so the
  // progress panel says it is about to re-render instead of reporting an error.
  const [queuedChange, setQueuedChange] = useState(false);
  // One phase drives the progress panel, the disabled states and the
  // accessibility announcements (see lib/render-phase.js).
  const [phase, setPhase] = useState(RENDER_PHASE.idle);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [hintIndex, setHintIndex] = useState(0);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(null);
  const isLoading = isBusy(phase);
  const dispatchPhase = useCallback(
    (event) => setPhase((current) => reduceRenderPhase(current, event)),
    []
  );
  const renderStartedAtRef = useRef(0);
  const autoGenerateTimeoutRef = useRef(null);
  // Monotonic id of the newest generate request; older responses are ignored so
  // the preview never points at an outdated render.
  const generateRequestRef = useRef(0);
  // Aborts the in-flight `/api/generate` when a newer change arrives, so a slow
  // earlier render cannot surface for the newest settings.
  const generateAbortRef = useRef(null);
  // Always points at the newest `generateReport`, so a replay after a render
  // uses the current form state instead of the closure of the old request.
  const generateRef = useRef(null);
  // Consecutive queue (`429`) retries; reset by any successful render.
  const autoRetryRef = useRef(0);
  // True while the newest request is in flight, so the debounced auto-generate
  // can never start a second render next to an explicit Check & Generate.
  const isGeneratingRef = useRef(false);
  // A config change that arrived during a render is replayed once it finishes.
  const pendingAutoGenerateRef = useRef(false);
  // True only after the current credentials were validated in this session.
  const credsReadyRef = useRef(false);
  // The PNG behind the preview, fetched right after a render so the share sheet
  // opens synchronously inside the click gesture: iOS Safari rejects
  // navigator.share once an await has consumed the gesture.
  const reportBlobRef = useRef(null);
  // Data signature of the report currently in the preview (null until the first
  // render of this page). A different signature means the preview is stale.
  const renderedDataRef = useRef(null);
  const pendingDataChangeRef = useRef(false);
  // The real preview column, so the phone mini-card hides while it is on screen.
  const previewRef = useRef(null);

  // The page in view, as a URL: the preview <img> and every action read this
  // instead of imageUrl, so copy/download/share always follow the arrows.
  const pageImageUrl = withReportPage(imageUrl, page, pageCount);

  // Username of the selected source; each source keeps its own value so
  // switching back and forth does not mix identities. The import has no
  // account: its label comes from the history uploaded in this browser.
  const importSource = isImportSource(source);
  const username = importSource ? importedLabel : usernames[source];
  const sourceLabel = importSource ? 'Spotify export' : sourceName(source);
  const currentDataSignature = dataSignature({ source, username, customDateRange, from, to });
  // Read by the debounced render and the replay timer, which run with the state
  // of the render that scheduled them.
  const dataSignatureRef = useRef(currentDataSignature);
  dataSignatureRef.current = currentDataSignature;

  function markPendingDataChange() {
    pendingDataChangeRef.current = true;
    setPendingDataChange(true);
  }

  function revealStalePreview() {
    pendingDataChangeRef.current = false;
    setPendingDataChange(false);
  }

  /**
   * Schedules the debounced auto-render. Used by option changes and by the
   * bounded retry after a full render queue; the callback always renders the
   * newest settings.
   */
  function scheduleAutoGenerate(delayMs = 500) {
    if (autoGenerateTimeoutRef.current) clearTimeout(autoGenerateTimeoutRef.current);
    autoGenerateTimeoutRef.current = setTimeout(() => {
      if (!credsReadyRef.current) return;
      // A period/account change needs the explicit fetch action: a colour change
      // alone must never trigger a silent provider fetch.
      if (dataSignatureRef.current !== renderedDataRef.current) {
        markPendingDataChange();
        return;
      }
      // Never race an explicit Check & Generate / Force Fetch: a second request
      // for the same run can supersede the first and leave a blank preview.
      if (isGeneratingRef.current) {
        pendingAutoGenerateRef.current = true;
        setQueuedChange(true);
        return;
      }
      generateRef.current(false);
    }, delayMs);
  }

  function updateUsername(value) {
    setUsernames((current) => ({ ...current, [source]: value }));
  }

  // A period or account change needs a fresh provider fetch, so it never
  // auto-generates: it marks the preview as out of date and waits for the
  // explicit "Fetch new data" action instead.
  useEffect(() => {
    if (renderedDataRef.current === null) {
      renderedDataRef.current = currentDataSignature;
      return;
    }
    // Without a preview there is nothing to mark as out of date: the first
    // render after checking the account uses the form's current data anyway.
    const stale = currentDataSignature !== renderedDataRef.current && Boolean(imageUrl);
    pendingDataChangeRef.current = stale;
    setPendingDataChange(stale);
    if (stale && autoGenerateTimeoutRef.current) {
      clearTimeout(autoGenerateTimeoutRef.current);
      autoGenerateTimeoutRef.current = null;
    }
  }, [currentDataSignature, imageUrl]);

  // Auto-generate on config changes (debounced)
  useEffect(() => {
    scheduleAutoGenerate(500);
    return () => {
      if (autoGenerateTimeoutRef.current) {
        clearTimeout(autoGenerateTimeoutRef.current);
      }
    };
  }, [font, fontSecondary, useSecondaryFont, bg, accent, footer, displayName, mosaicArtistCount, wordCloudTagCount, wordCloudIncludeTags, enableMosaic, enableStatistics, enableTopItems, enableWordCloud, textColorMode, timeUnits, enableBusiestDay, enableRhythm, enableWeekday, enableStreak, enableGenreBars, enableConcentration]);

  // Elapsed timer and hint rotation for the progress panel. Both stop as soon
  // as the phase leaves the busy states, so an idle page never re-renders.
  useEffect(() => {
    if (!isBusy(phase)) {
      renderStartedAtRef.current = 0;
      setElapsedMs(0);
      return;
    }
    if (!renderStartedAtRef.current) renderStartedAtRef.current = Date.now();
    const tick = () => setElapsedMs(Date.now() - renderStartedAtRef.current);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== RENDER_PHASE.rendering) return;
    const id = setInterval(() => setHintIndex((index) => index + 1), 6000);
    return () => clearInterval(id);
  }, [phase]);

  // Restore the account this browser remembers. /app, /stats and /wrapped share
  // one entry; older versions kept three separate keys and could remember the
  // Last.fm API key, so migration drops those keys and the key with them.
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

  // Changing the source or either field invalidates the previous check and
  // hides the preview.
  useEffect(() => {
    credsReadyRef.current = false;
    setCredState('idle');
    setCredStatus('');
    setImageUrl(null);
    dispatchPhase({ type: 'reset' });
    setRetryAfterSeconds(null);
  }, [source, username, apiKey, dispatchPhase]);

  // Restore the last look generated in this period. Presentation only: the
  // account lives in its own shared entry (web/lib/account.js). loadFonts()
  // re-validates the restored family once the Typst catalogue resolves.
  useEffect(() => {
    const saved = readLayout(window.localStorage);
    if (!saved) return;

    if (saved.font) setFont(saved.font);
    if (saved.fontSecondary) setFontSecondary(saved.fontSecondary);
    if (typeof saved.useSecondaryFont === 'boolean') setUseSecondaryFont(saved.useSecondaryFont);
    if (saved.bg) setBg(saved.bg);
    if (saved.accent) setAccent(saved.accent);
    if (typeof saved.footer === 'string') setFooter(saved.footer);
    if (typeof saved.displayName === 'string') setDisplayName(saved.displayName);
    if (saved.mosaicArtistCount) setMosaicArtistCount(saved.mosaicArtistCount);
    if (saved.wordCloudTagCount) setWordCloudTagCount(saved.wordCloudTagCount);
    if (typeof saved.wordCloudIncludeTags === 'boolean') {
      setWordCloudIncludeTags(saved.wordCloudIncludeTags);
    }
    if (typeof saved.enableMosaic === 'boolean') setEnableMosaic(saved.enableMosaic);
    if (typeof saved.enableStatistics === 'boolean') setEnableStatistics(saved.enableStatistics);
    if (typeof saved.enableTopItems === 'boolean') setEnableTopItems(saved.enableTopItems);
    if (typeof saved.enableWordCloud === 'boolean') setEnableWordCloud(saved.enableWordCloud);
    for (const [key, setter] of [
      ['enableBusiestDay', setEnableBusiestDay],
      ['enableRhythm', setEnableRhythm],
      ['enableWeekday', setEnableWeekday],
      ['enableStreak', setEnableStreak],
      ['enableGenreBars', setEnableGenreBars],
      ['enableConcentration', setEnableConcentration],
    ]) {
      if (typeof saved[key] === 'boolean') setter(saved[key]);
    }
    if (saved.textColorMode) setTextColorMode(saved.textColorMode);
    if (saved.timeUnits) setTimeUnits(saved.timeUnits);
    if (typeof saved.customDateRange === 'boolean') setCustomDateRange(saved.customDateRange);
    setFrom(saved.from || '');
    setTo(saved.to || '');
  }, []);

  // Build the month tiles on the client (local time) and keep the tile selection
  // in sync with from/to, including manual edits in the Advanced inputs.
  useEffect(() => {
    setMonthTiles(lastMonths(new Date(), 12));
  }, []);

  useEffect(() => {
    if (monthTiles.length === 0) return;
    if (!customDateRange) {
      const latest = monthTiles[0].key;
      setMonthSelection([latest]);
      setMonthAnchor(latest);
      return;
    }
    const keys = rangeToMonths(from, to);
    setMonthSelection(keys);
    setMonthAnchor((current) => (current && keys.includes(current) ? current : keys[0] || null));
  }, [customDateRange, from, to, monthTiles]);

  // A tile click selects one month; Shift/Ctrl/Cmd extends from the anchor into
  // a contiguous range; in "Select multiple" mode a tap toggles that month and the
  // range spans the first and last selected month. Clearing returns to the
  // default month.
  function selectMonths(key, { extend = false, toggle = false } = {}) {
    const next = toggle
      ? toggleMonthInMultiSelect(monthSelection, key)
      : toggleMonthSelection(monthSelection, key, { extend, anchor: monthAnchor });
    setMonthSelection(next);
    if (toggle) setMonthAnchor(next.includes(key) ? key : next[0] || null);
    else setMonthAnchor(extend && next.length > 1 ? monthAnchor : key);

    if (next.length === 0) {
      setCustomDateRange(false);
      setFrom('');
      setTo('');
      return;
    }
    const range = monthsToRange(next);
    setFrom(range.from);
    setTo(range.to);
    setCustomDateRange(true);
  }

  // Device-neutral hint: the modifier-key shortcut no longer has to be the only
  // way to pick several months.
  function periodHint() {
    const selectionRange = monthsToRange(monthSelection);
    const fromLabel = from || selectionRange.from;
    const toLabel = to || selectionRange.to;

    if (multiSelectMonths) {
      if (monthSelection.length === 0) return 'Select multiple: tap a month to start.';
      const count = monthSelection.length;
      return `${count} ${count === 1 ? 'month' : 'months'} selected: ${fromLabel} → ${toLabel}. Tap a month to add or remove it; turn Select multiple off to keep the range.`;
    }
    if (customDateRange && from && to) {
      return `Selected range: ${from} → ${to}. Use Select multiple (or Shift-click) to pick more than one month.`;
    }
    if (customDateRange) return 'Pick both dates in Advanced for a custom range.';
    return 'Default: previous full calendar month. Use Select multiple to pick more than one month.';
  }

  // "Reset look" clears the remembered layout and restores the documented
  // defaults; credentials are untouched.
  function resetLook() {
    clearLayout(window.localStorage);
    const defaultFont = pickDefaultFont(typstFaces) || 'Segoe UI';
    setFont(defaultFont);
    setFontSecondary(defaultFont);
    setUseSecondaryFont(false);
    setBg(DEFAULT_BG);
    setAccent(DEFAULT_ACCENT);
    setFooter('Generated by Story.report');
    setDisplayName('');
    setMosaicArtistCount(8);
    setWordCloudTagCount(30);
    setWordCloudIncludeTags(true);
    setEnableMosaic(true);
    setEnableStatistics(true);
    setEnableTopItems(true);
    setEnableWordCloud(true);
    setEnableBusiestDay(false);
    setEnableRhythm(false);
    setEnableWeekday(false);
    setEnableStreak(false);
    setEnableGenreBars(false);
    setEnableConcentration(false);
    setTextColorMode('auto');
    setTimeUnits('auto');
    setMultiSelectMonths(false);
    setCustomDateRange(false);
    setFrom('');
    setTo('');
  }

  // "Forget this account" clears the shared entry and the account fields; the
  // run cookie and any rendered report are left alone.
  function forgetRememberedAccount() {
    forgetAccount(window.localStorage);
    setUsernames({ listenbrainz: '', lastfm: '', librefm: '' });
    setApiKey('');
    setHasRememberedAccount(false);
  }

  // Secondary font falls back to the primary one when the option is off.
  const effectiveSecondaryFont = useSecondaryFont ? fontSecondary : font;

  // Load the list of fonts Typst can render and hide unavailable ones. The
  // response also says whether this instance accepts a download, so the button
  // only appears where it can actually work.
  const loadFonts = useCallback(async (refresh = false) => {
    try {
      const resp = await fetch(`/api/fonts${refresh ? '?refresh=1' : ''}`);
      const parsed = await readJsonResponse(resp);
      const data = parsed.ok ? parsed.data : null;
      const faces = data && data.ok ? data.fonts : null;
      if (data) setCanDownloadFonts(data.canDownload === true);
      setTypstFaces(faces);
      if (faces) {
        setFont((current) =>
          isTypstFontAvailable(current, faces) ? current : pickDefaultFont(faces)
        );
        setFontSecondary((current) =>
          isTypstFontAvailable(current, faces) ? current : pickDefaultFont(faces)
        );
      }
      return faces;
    } catch {
      setTypstFaces(null);
      return null;
    }
  }, []);

  useEffect(() => {
    loadFonts(false);
  }, [loadFonts]);

  // Warm up the webfonts used to preview the bundled families. Called on the
  // first interaction with the font <select> so the dropdown items are drawn in
  // their own typeface as soon as the popup opens (instead of on page load).
  const fontPreviewWarmedRef = useRef(false);
  function warmUpFontPreviews() {
    if (fontPreviewWarmedRef.current) return;
    fontPreviewWarmedRef.current = true;
    if (typeof document === 'undefined' || !document.fonts) return;
    GOOGLE_FONT_FAMILIES.forEach((family) => {
      document.fonts.load(`16px "${family}"`).catch(() => {});
    });
  }

  // Download the bundled Google Fonts. The route clears the server cache on
  // success, so a plain reload of the catalogue shows the new families without
  // needing ALLOW_FONT_REFRESH.
  async function fetchGoogleFonts() {
    if (fontFetching) return;
    setFontFetching(true);
    setFontFetchStatus(statusMessage('progress', 'Downloading Google Fonts…'));
    try {
      const resp = await fetch('/api/fetch-fonts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const parsed = await readJsonResponse(resp);
      const data = parsed.ok ? parsed.data : null;
      if (data && data.ok) {
        const faces = await loadFonts(false);
        setFontFetchStatus(
          statusMessage('success', `Done — ${faces ? faces.length : 0} fonts bundled`)
        );
        setTimeout(() => setFontFetchStatus(null), 4000);
      } else {
        setFontFetchStatus(
          statusMessage('error', (data && data.error) || parsed.error || 'Could not download fonts')
        );
      }
    } catch (err) {
      setFontFetchStatus(statusMessage('error', err.message));
    } finally {
      setFontFetching(false);
    }
  }

  // Catalog fonts filtered to what Typst can actually render on this machine.
  const visibleFontGroups = useMemo(() => {
    if (!typstFaces) return FONT_GROUPS;
    return FONT_GROUPS.map((group) => ({
      ...group,
      options: group.options.filter((opt) => isTypstFontAvailable(opt.value, typstFaces)),
    })).filter((group) => group.options.length > 0);
  }, [typstFaces]);

  // Enter in the account fields starts the same flow as the button. The
  // predicate mirrors the button's disabled state so the key is a no-op while
  // a check or render is already running.
  function handleAccountKeyDown(event) {
    if (!isEnterKey(event)) return;
    if (!canStartCheck({ credState, isLoading, username, apiKey, source })) return;
    event.preventDefault();
    checkCredentials();
  }

  async function checkCredentials() {
    const user = username.trim();
    const key = apiKey.trim();
    const needsKey = source === 'lastfm';

    if (!user || (needsKey && !key)) {
      credsReadyRef.current = false;
      setCredState('error');
      setCredStatus(
        needsKey
          ? 'A Last.fm username and API key are required.'
          : importSource
            ? 'Import your Spotify export first.'
            : `A ${sourceLabel} username is required.`
      );
      return;
    }

    setCredState('checking');
    setCredStatus('Checking the account…');
    dispatchPhase({ type: 'check-start' });
    setRetryAfterSeconds(null);
    try {
      const resp = await fetch('/api/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, username: user, apiKey: needsKey ? key : '' }),
      });
      const parsed = await readJsonResponse(resp);
      if (!parsed.ok) {
        setCredState('error');
        setCredStatus(parsed.error);
        dispatchPhase({ type: 'check-end' });
        return;
      }
      const data = parsed.data;
      if (data.ok) {
        const unit = source === 'lastfm' ? 'scrobbles' : 'listens';
        credsReadyRef.current = true;
        setCredState('ok');
        setCredStatus(
          `Valid: ${data.user.username} — ${data.user.totalListens.toLocaleString('en-US')} ${unit}`
        );
        // A verified account is the one this browser remembers for all three
        // modules. The API key stays in memory for this render only, and an
        // uploaded export has no account to remember.
        if (!importSource && saveAccount(window.localStorage, { source, username: user })) {
          setHasRememberedAccount(true);
        }
        // Credentials verified — regenerate using them right away.
        generateReport(true);
      } else {
        setCredState('error');
        setCredStatus(data.error || 'Invalid credentials');
        dispatchPhase({ type: 'check-end' });
      }
    } catch (err) {
      setCredState('error');
      setCredStatus(err.message);
      dispatchPhase({ type: 'check-end' });
    }
  }

  // The queue can answer "superseded" when a newer request for this run replaced
  // ours. The newer render is still running, so wait for its PNG instead of
  // pointing the preview at a file that does not exist yet.
  async function pollForReportImage(requestId, { deadlineMs = 150000 } = {}) {
    const deadline = Date.now() + deadlineMs;
    while (Date.now() < deadline) {
      if (requestId !== generateRequestRef.current) return false;
      const url = '/api/report-image?ts=' + Date.now();
      if (await waitForReportImage(url, { timeoutMs: 10000 })) return true;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return false;
  }

  async function generateReport(forceFetch = false) {
    if (!credsReadyRef.current) {
      setStatus(
        statusMessage(
          'error',
          source === 'lastfm'
            ? 'Verify your Last.fm username and API key first.'
            : importSource
              ? 'Import your Spotify export first.'
              : `Verify your ${sourceLabel} username first.`
        )
      );
      return;
    }
    const requestId = ++generateRequestRef.current;
    // The previous request is irrelevant now: stop waiting for its answer so a
    // slow earlier render cannot decorate the newest settings.
    if (generateAbortRef.current) generateAbortRef.current.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;
    // Remember which data this request is for, so a success can clear the
    // "out of date" state only if the form still matches it.
    const requestSignature = dataSignature({ source, username, customDateRange, from, to });
    isGeneratingRef.current = true;
    setQueuedChange(false);
    setStatus(null);
    setRetryAfterSeconds(null);
    dispatchPhase({ type: 'render-start' });
    // Keep the previous preview visible until the new PNG has loaded; a failed
    // render must not replace a working report with an empty panel.
    reportBlobRef.current = null;
    try {
      const resp = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          font,
          fontSecondary: effectiveSecondaryFont,
          bg,
          accent,
          // Only send a custom range when the user enabled it; otherwise the
          // generator uses the previous full calendar month.
          from: customDateRange ? from : '',
          to: customDateRange ? to : '',
          footer,
          displayName: displayName.trim(),
          forceFetch,
          mosaicArtistCount,
          wordCloudTagCount,
          wordCloudIncludeTags,
          enableMosaic,
          enableStatistics,
          enableTopItems,
          enableWordCloud,
          enableBusiestDay,
          enableRhythm,
          enableWeekday,
          enableStreak,
          enableGenreBars,
          enableConcentration,
          textColorMode,
          timeUnits,
          source,
          username: username.trim(),
          apiKey: source === 'lastfm' ? apiKey.trim() : '',
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      const parsed = await readJsonResponse(resp);
      if (requestId !== generateRequestRef.current) return; // superseded by a newer run

      if (!parsed.ok) {
        dispatchPhase({ type: 'render-error' });
        setStatus(statusMessage('error', parsed.error));
        return;
      }

      const outcome = interpretGenerateResponse(parsed.data);
      if (outcome.state === 'error') {
        if (resp.status === 429) {
          const waitSeconds = parseRetryAfter(resp.headers.get('retry-after'));
          setRetryAfterSeconds(waitSeconds);
          dispatchPhase({ type: 'render-queued' });
          // The queue is full for everyone, not because these settings are
          // wrong: retry the newest settings a bounded number of times.
          if (autoRetryRef.current < MAX_QUEUE_RETRIES) {
            autoRetryRef.current += 1;
            scheduleAutoGenerate((waitSeconds || 5) * 1000);
          }
        } else {
          dispatchPhase({ type: 'render-error' });
        }
        setStatus(statusMessage('error', outcome.error));
        return;
      }

      let ready;
      if (outcome.state === 'inflight') {
        dispatchPhase({ type: 'render-inflight' });
        ready = await pollForReportImage(requestId);
      } else {
        ready = await waitForReportImage('/api/report-image?ts=' + Date.now());
      }
      if (requestId !== generateRequestRef.current) return;
      if (!ready) {
        dispatchPhase({ type: 'render-error' });
        setStatus(
          statusMessage(
            'error',
            'The render finished, but the preview did not load. Please retry.'
          )
        );
        return;
      }

      const version = Date.now();
      autoRetryRef.current = 0;
      dispatchPhase({ type: 'render-done' });
      // Remember the look for this period. Presentation only — no credentials.
      saveLayout(window.localStorage, {
        font,
        fontSecondary: effectiveSecondaryFont,
        useSecondaryFont,
        bg,
        accent,
        footer,
        displayName,
        mosaicArtistCount,
        wordCloudTagCount,
        wordCloudIncludeTags,
        enableMosaic,
        enableStatistics,
        enableTopItems,
        enableWordCloud,
        enableBusiestDay,
        enableRhythm,
        enableWeekday,
        enableStreak,
        enableGenreBars,
        enableConcentration,
        textColorMode,
        timeUnits,
        customDateRange,
        from: customDateRange ? from : '',
        to: customDateRange ? to : '',
      });
      // Mark the month(s) this run now has cached, so the tiles can show it
      // without another request.
      const renderedRange = customDateRange ? { from, to } : monthTiles[0] || { from: '', to: '' };
      const renderedMonths = rangeToMonths(renderedRange.from, renderedRange.to);
      if (renderedMonths.length) {
        setCachedMonthKeys((current) => [...new Set([...current, ...renderedMonths])]);
      }
      setStatus(statusMessage('success', 'Done!'));
      // Set the signature in the same commit that swaps the preview, so no
      // effect run can compare the old signature with the new image.
      renderedDataRef.current = requestSignature;
      // A superseded render answers without a page count, so ask the image
      // route for it in that case.
      const total =
        parsed.data && parsed.data.pages ? parseReportPages(parsed.data.pages) : await fetchReportPageCount();
      setImageVersion(version);
      setPageCount(total);
      setPage(1);
      setImageUrl('/api/report-image?ts=' + version);
      prefetchReportBlob(1, requestId);
      // Clear status after 2 seconds, unless a newer request replaced this one.
      setTimeout(() => {
        if (requestId === generateRequestRef.current) setStatus(null);
      }, 2000);
    } catch (err) {
      // An aborted request was replaced by a newer one: stay silent.
      if (err.name === 'AbortError') return;
      if (requestId !== generateRequestRef.current) return;
      dispatchPhase({ type: 'render-error' });
      setStatus(statusMessage('error', 'Error: ' + (err.message || 'The render failed.')));
    } finally {
      if (requestId === generateRequestRef.current) {
        isGeneratingRef.current = false;
        // Terminal state of the newest request: the preview either matches the
        // form now or the progress panel explains why it does not, so the
        // "needs fresh data" notice never outlives the render.
        revealStalePreview();
        setQueuedChange(false);
        // Tokens are single-use; ask Turnstile for a fresh one.
        if (turnstileToken) {
          setTurnstileToken('');
          setTurnstileReset((value) => value + 1);
        }
        if (pendingAutoGenerateRef.current) {
          pendingAutoGenerateRef.current = false;
          scheduleAutoGenerate(500);
        }
      }
    }
  }

  // The debounced render and the retry timer call this ref, never the closure of
  // the request that happened to be in flight when the change arrived.
  generateRef.current = generateReport;

  // ---- Preview actions (copy / download) ----

  // The page count travels with the PNG as a header, so a preview that was
  // restored or superseded still knows how many pages it can page through.
  async function fetchReportPageCount() {
    try {
      const resp = await fetch('/api/report-image?ts=' + Date.now(), {
        method: 'HEAD',
        cache: 'no-store',
      });
      if (!resp.ok) return 1;
      return parseReportPages(resp.headers.get('x-report-pages'));
    } catch {
      return 1;
    }
  }

  async function fetchReportBlob(pageNumber = page) {
    // Bypass every HTTP cache layer: the preview <img> may still show an older
    // render, and the downloaded file must match the latest generated PNG.
    const url = withReportPage(`/api/report-image?ts=${Date.now()}`, pageNumber, pageCount);
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.blob();
  }

  /**
   * Keep one page's PNG in memory so a share handler can call
   * navigator.share() before its first await. Never rejects: on failure the
   * share actions fall back to downloading the image.
   */
  async function prefetchReportBlob(pageNumber = 1, requestId = generateRequestRef.current) {
    try {
      const blob = await fetchReportBlob(pageNumber);
      // Drop a prefetch that finished after a newer render started.
      if (requestId === generateRequestRef.current) {
        reportBlobRef.current = { page: pageNumber, blob };
      }
    } catch {
      if (requestId === generateRequestRef.current) reportBlobRef.current = null;
    }
  }

  // Follow the arrows with the prefetch, so sharing the page in view keeps the
  // click gesture the share sheet needs.
  useEffect(() => {
    if (!imageUrl || page === 1) return;
    prefetchReportBlob(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl, page, pageCount]);

  /** The cached PNG of the page in view as a File, or null when it is missing. */
  function cachedReportFile() {
    const cached = reportBlobRef.current;
    if (!cached || cached.page !== page) return null;
    return new File([cached.blob], reportFilename(new Date(), page, pageCount), {
      type: cached.blob.type || 'image/png',
    });
  }

  async function downloadReportImage(successMessage = 'PNG downloaded') {
    const href = reportDownloadUrl(pageImageUrl);
    if (!href) return;
    // A plain link to the attachment URL: the browser downloads it without
    // navigating, so no blob: URL is created and iOS stays on the page.
    const a = document.createElement('a');
    a.href = href;
    a.download = reportFilename(new Date(), page, pageCount);
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setCopyStatus(statusMessage('success', successMessage));
    setTimeout(() => setCopyStatus(null), 4000);
  }

  async function copyReportImage() {
    if (!pageImageUrl) return;
    // The async clipboard image API needs a secure context (HTTPS or localhost).
    if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      setCopyStatus(
        statusMessage(
          'error',
          'Copying an image requires HTTPS or localhost — use "Download" instead.'
        )
      );
      return;
    }
    try {
      const blob = await fetchReportBlob(page);
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
      setCopyStatus(statusMessage('success', 'Image copied to clipboard'));
    } catch (err) {
      setCopyStatus(statusMessage('error', err.message));
    } finally {
      setTimeout(() => setCopyStatus(null), 4000);
    }
  }

  // ---- Share actions ----

  // navigator.share with files is not available everywhere; probe once so the
  // button only shows up where sharing the PNG actually works.
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || typeof File === 'undefined') {
      return;
    }
    try {
      const probe = new File(['0'], 'report.png', { type: 'image/png' });
      setCanNativeShare(navigator.canShare({ files: [probe] }));
    } catch {
      setCanNativeShare(false);
    }
  }, []);

  // The rendered PNG is not hosted, so shared links point at the app itself.
  function appShareUrl() {
    return typeof window === 'undefined' ? '' : `${window.location.origin}/app`;
  }

  function flashCopyStatus(tone, text, timeout = 6000) {
    setCopyStatus(statusMessage(tone, text));
    setTimeout(() => setCopyStatus(null), timeout);
  }

  // Dismissing the share sheet is not an error.
  function handleShareFailure(err) {
    if (err && err.name === 'AbortError') return;
    flashCopyStatus('error', (err && err.message) || 'Could not share the image');
  }

  async function shareNative() {
    if (!pageImageUrl) return;
    // Same gesture rule as Instagram: navigator.share() has to run before the
    // first await, so a prefetched PNG is shared straight from the click.
    const cached = cachedReportFile();
    if (cached) {
      try {
        navigator.share(buildNativeSharePayload(cached, { displayName })).then(
          () => flashCopyStatus('success', 'Shared'),
          handleShareFailure
        );
      } catch (err) {
        handleShareFailure(err);
      }
      return;
    }
    // Prefetch missed or failed: fetch the PNG, then share.
    try {
      const blob = await fetchReportBlob(page);
      const file = new File([blob], reportFilename(new Date(), page, pageCount), {
        type: blob.type || 'image/png',
      });
      await navigator.share(buildNativeSharePayload(file, { displayName }));
      flashCopyStatus('success', 'Shared');
    } catch (err) {
      handleShareFailure(err);
    }
  }

  function shareToInstagram() {
    if (!pageImageUrl) return;
    const file = cachedReportFile();
    // Instagram registers with the system share sheet on Android and iOS, and
    // that is the only way a web page can hand it the image. The call must stay
    // inside the click gesture, so it uses the prefetched blob and no await.
    const canShareFile =
      file &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] });
    if (canShareFile) {
      navigator
        .share(buildNativeSharePayload(file, { displayName }))
        .then(
          () => flashCopyStatus('success', 'Shared — pick Instagram in the share sheet'),
          (err) => {
            // Dismissing the share sheet is not an error.
            if (err && err.name === 'AbortError') return;
            flashCopyStatus('error', err.message || 'Could not open the share sheet');
          }
        );
      return;
    }
    // Desktop and browsers without file sharing: save the PNG instead.
    downloadReportImage('PNG saved — in Instagram pick "Add to story" → choose the image.');
  }

  function shareToX() {
    window.open(
      buildXIntentUrl({ text: buildShareText({ displayName }), url: appShareUrl() }),
      '_blank',
      'noopener,noreferrer'
    );
    flashCopyStatus('success', 'Opened the X share dialog', 3000);
  }

  // ---- Color presets from generated images ----

  // Sample the image, run median-cut quantization and return a { bg, accent }
  // hex pair extracted from the artwork.
  async function extractPaletteFromAsset(file) {
    return paletteFromUrl(`/api/report-assets?file=${encodeURIComponent(file)}`);
  }

  async function applyImagePreset(type) {
    const labels = { artist: 'Top Artist', album: 'Top Album', track: 'Top Track' };
    setStatus(
      statusMessage('progress', `Extracting colors from ${labels[type] || type} image...`)
    );
    try {
      const resp = await fetch('/api/report-images');
      const parsed = await readJsonResponse(resp);
      if (!parsed.ok) throw new Error(parsed.error);
      const data = parsed.data;
      if (!data.ok) throw new Error(data.error || 'No report images available');
      const file = data.images && data.images[type];
      if (!file) throw new Error(`No ${labels[type] || type} image available yet`);

      const { bg: newBg, accent: newAccent } = await extractPaletteFromAsset(file);
      setBg(newBg);
      setAccent(newAccent);
      setStatus(statusMessage('success', `${labels[type] || type} preset applied`));
      setTimeout(() => setStatus(null), 2000);
    } catch (err) {
      setStatus(statusMessage('error', err.message));
    }
  }

  // Shared <option> list for both font selects (each label previewed in its face).
  const renderFontOptions = () =>
    visibleFontGroups.map((group) => (
      <optgroup key={group.label} label={group.label}>
        {group.options.map((opt) => (
          <option key={opt.value} value={opt.value} style={{ fontFamily: fontPreviewFamily(opt.value) }}>
            {opt.label}
          </option>
        ))}
      </optgroup>
    ));

  // Layout (grid, breakpoints, sticky preview) lives in globals.css because
  // inline styles cannot express media queries.
  const containerStyle = {
    fontFamily: "'Segoe UI', Arial, sans-serif",
    background: 'linear-gradient(135deg, #0a0a0a 0%, #1a1a1a 100%)',
    color: '#eee',
    minHeight: '100vh',
  };

  const formStyle = {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  };

  const labelStyle = {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    fontSize: '14px',
    fontWeight: '500',
  };

  const labelTextStyle = {
    color: '#aaa',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    fontSize: '12px',
  };

  const inputStyle = {
    padding: '10px 12px',
    borderRadius: '6px',
    border: '1px solid #333',
    background: '#1a1a1a',
    color: '#eee',
    fontSize: '14px',
    transition: 'all 0.2s ease',
  };

  const selectStyle = {
    ...inputStyle,
    cursor: 'pointer',
  };

  const buttonStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    padding: '10px 16px',
    borderRadius: '6px',
    border: 'none',
    background: '#e8d5a3',
    color: '#0a0a0a',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '14px',
    transition: 'all 0.2s ease',
    whiteSpace: 'nowrap',
  };

  const buttonSecondaryStyle = {
    ...buttonStyle,
    background: '#333',
    color: '#eee',
  };

  const buttonsContainerStyle = {
    display: 'flex',
    gap: '8px',
    flexDirection: 'column',
  };

  const statusStyle = {
    fontSize: '14px',
    fontWeight: '500',
    minHeight: '20px',
  };

  // Persistent helper note above the source selector. Same visual weight as the
  // helper text (role="note", not an alert) and AA contrast on the dark panel.
  const noteStyle = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    padding: '10px 12px',
    border: '1px solid #2a2a2a',
    borderLeft: '3px solid #e8d5a3',
    borderRadius: '8px',
    background: '#161616',
    color: '#c9c9c9',
    fontSize: '12px',
    fontWeight: '400',
    lineHeight: 1.5,
    textTransform: 'none',
    letterSpacing: 0,
  };

  const noteLinkStyle = {
    color: '#00d9ff',
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
  };

  const credStatusStyle = {
    fontSize: '13px',
    fontWeight: '500',
    minHeight: '18px',
  };

  const linkStyle = {
    color: '#e8d5a3',
    fontSize: '12px',
    fontWeight: '400',
    textTransform: 'none',
    letterSpacing: '0',
    textDecoration: 'underline',
  };

  const presetButtonStyle = {
    ...buttonSecondaryStyle,
    flex: 1,
    minWidth: '110px',
  };

  return (
    <>
    <div className="generator-shell" style={containerStyle}>
      {/* React hoists these into <head>; they only warm up the font previews. */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      <div className="generator-panel">
        <a href="/" style={{ fontSize: '13px', color: '#8a8a8a', textDecoration: 'none' }}>
          ← Back to overview
        </a>
        <p style={{ margin: '6px 0 0', fontSize: '13px' }}>
          <Link href="/wrapped" style={{ color: '#e8d5a3', textDecoration: 'none' }}>
            Yearly wrapped deck →
          </Link>
        </p>
        <h1 style={{ marginTop: '8px', marginBottom: '16px' }}>
          <img
            src="/brand/wordmark.svg"
            alt="Story.report"
            width="300"
            height="44"
            style={{ display: 'block', height: '30px', width: 'auto' }}
          />
        </h1>

        <div style={formStyle}>
          {/* Data source and account */}
          <div style={{ borderBottom: '1px solid #333', paddingBottom: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <span style={labelTextStyle}>Listening History</span>

            {/* Read before a source is chosen: ListenBrainz is free, Last.fm
                needs a Pro-backed API key since 1 December 2026. */}
            <div role="note" style={noteStyle}>
              <Alert size="1.1em" style={{ marginTop: '0.15em', color: '#e8d5a3' }} />
              <div>
                <strong style={{ color: '#ececec' }}>ListenBrainz needs only a username</strong> —
                no API key. Since 1 December 2026 a Last.fm API key requires a{' '}
                <strong style={{ color: '#ececec' }}>Last.fm Pro</strong> subscription, so the
                legacy Last.fm path only works with a Pro account.{' '}
                <a
                  href="https://www.last.fm/api/account/create"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={noteLinkStyle}
                >
                  Create a Last.fm API key
                  <ExternalLink size="0.9em" style={{ display: 'inline-block', verticalAlign: '-0.1em', marginLeft: '3px' }} />
                </a>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              {SOURCE_OPTIONS.map((option) => {
                const active = source === option.id;
                return (
                  <Tooltip key={option.id} label={option.hint}>
                    <button
                      type="button"
                      onClick={() => setSource(option.id)}
                      style={{
                        ...presetButtonStyle,
                        background: active ? '#e8d5a3' : '#2a2a2a',
                        color: active ? '#0a0a0a' : '#ddd',
                        border: `1px solid ${active ? '#e8d5a3' : '#333'}`,
                      }}
                    >
                      {option.label}
                    </button>
                  </Tooltip>
                );
              })}
            </div>

            <ImportNote />

            {importSource ? (
              <SpotifyImport
                onImported={(info) => {
                  setImportedLabel(info?.label || 'Spotify export');
                  credsReadyRef.current = false;
                  setCredState('idle');
                  setCredStatus('');
                }}
                turnstileToken={turnstileToken}
              />
            ) : (
              <label style={labelStyle}>
                <span style={{ ...labelTextStyle, textTransform: 'none', letterSpacing: '0' }}>
                  {sourceLabel} Username
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => updateUsername(e.target.value)}
                  onKeyDown={handleAccountKeyDown}
                  style={inputStyle}
                  placeholder="e.g. your_username"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="go"
                />
              </label>
            )}

            {source === 'lastfm' && (
              <label style={labelStyle}>
                <span style={{ ...labelTextStyle, textTransform: 'none', letterSpacing: '0' }}>
                  API Key{' '}
                  <a
                    href="https://www.last.fm/api/account/create"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ ...linkStyle, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                  >
                    Get an API key
                    <ExternalLink size="1em" />
                  </a>
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    onKeyDown={handleAccountKeyDown}
                    style={{ ...inputStyle, flex: 1, fontFamily: showApiKey ? "'Consolas', monospace" : 'inherit' }}
                    placeholder="32-character key from last.fm/api"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="API Key"
                    enterKeyHint="go"
                  />
                  <Tooltip label={showApiKey ? 'Hide key' : 'Show key'}>
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '10px 12px',
                        borderRadius: '6px',
                        border: '1px solid #333',
                        background: '#2a2a2a',
                        color: '#aaa',
                        cursor: 'pointer',
                        fontSize: '14px',
                        fontWeight: '600',
                      }}
                      aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                      aria-pressed={showApiKey}
                    >
                      {showApiKey ? <EyeOff /> : <Eye />}
                    </button>
                  </Tooltip>
                </div>
              </label>
            )}

            <Turnstile onToken={setTurnstileToken} resetKey={turnstileReset} />

            <button
              type="button"
              onClick={checkCredentials}
              style={buttonStyle}
              disabled={
                credState === 'checking' ||
                isLoading ||
                !username.trim() ||
                (source === 'lastfm' && !apiKey.trim())
              }
            >
              {credState === 'checking' ? <Spinner /> : <Search />}
              Check &amp; Generate
            </button>

            <StatusLine
              message={
                credStatus
                  ? statusMessage(
                      credState === 'error' ? 'error' : credState === 'ok' ? 'success' : 'progress',
                      credStatus
                    )
                  : null
              }
              style={credStatusStyle}
            />

            <p style={{ margin: 0, color: '#8a8a8a', fontSize: '12px', fontWeight: '400', lineHeight: 1.5 }}>
              {hasRememberedAccount
                ? 'This browser remembers the source and username for the generator, statistics and yearly wrapped. The API key is never stored.'
                : 'A verified account is remembered in this browser for the generator, statistics and yearly wrapped. The API key is never stored.'}
            </p>

            {hasRememberedAccount && (
              <ForgetAccountButton
                onForgot={forgetRememberedAccount}
                style={{
                  alignSelf: 'flex-start',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  color: '#8a8a8a',
                  fontSize: '12px',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              />
            )}

            <span style={{ color: '#8a8a8a', fontSize: '12px', fontWeight: '400', textTransform: 'none', letterSpacing: '0' }}>
              {source === 'lastfm'
                ? 'Last.fm needs a Pro API key — see the note above.'
                : importSource
                  ? 'Reads the export you upload here — no account and no API key.'
                  : 'No API key needed — see the note above.'}
            </span>
          </div>

          {/* Report period: month tiles, with the raw inputs behind Advanced. */}
          <div style={{ borderTop: '1px solid #333', paddingTop: '12px', marginTop: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span style={labelTextStyle}>Report Period</span>
              <Tooltip label="Type an arbitrary date range">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((value) => !value)}
                  aria-expanded={showAdvanced}
                  style={{ ...buttonSecondaryStyle, fontSize: '12px', padding: '6px 10px' }}
                >
                  {showAdvanced ? 'Hide advanced' : 'Advanced'}
                </button>
              </Tooltip>
            </div>

            <div style={{ marginTop: '8px' }}>
              <MonthPicker
                months={monthTiles}
                selected={monthSelection}
                cachedMonths={cachedMonthKeys}
                onSelect={selectMonths}
                multiSelect={multiSelectMonths}
                onToggleMultiSelect={() => setMultiSelectMonths((value) => !value)}
              />
            </div>

            <span style={{ color: '#8a8a8a', fontSize: '12px', fontWeight: '400', display: 'block', marginTop: '6px' }}>
              {periodHint()}
            </span>

            {showAdvanced && (
              <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
                <label style={{ ...labelStyle, flex: 1 }}>
                  <span style={{ ...labelTextStyle, textTransform: 'none', letterSpacing: '0' }}>Date From</span>
                  <input
                    type="date"
                    value={from}
                    onChange={(event) => {
                      setCustomDateRange(true);
                      setFrom(event.target.value);
                    }}
                    style={inputStyle}
                  />
                </label>
                <label style={{ ...labelStyle, flex: 1 }}>
                  <span style={{ ...labelTextStyle, textTransform: 'none', letterSpacing: '0' }}>Date To</span>
                  <input
                    type="date"
                    value={to}
                    onChange={(event) => {
                      setCustomDateRange(true);
                      setTo(event.target.value);
                    }}
                    style={inputStyle}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Display name shown in the report header */}
          <label style={labelStyle}>
            <span style={labelTextStyle}>Display Name</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={inputStyle}
              placeholder="Leave empty to use your username"
              maxLength={60}
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          {/* Primary font */}
          <label style={labelStyle}>
            <span style={labelTextStyle}>Primary Font</span>
            <select
              value={font}
              onChange={(e) => setFont(e.target.value)}
              onMouseDown={warmUpFontPreviews}
              onFocus={warmUpFontPreviews}
              style={{
                ...selectStyle,
                fontFamily: fontPreviewFamily(font),
              }}
            >
              {renderFontOptions()}
            </select>
          </label>

          {/* Secondary font (defaults to the primary one) */}
          <label style={labelStyle}>
            <span style={{ ...labelTextStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span>Secondary Font</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', textTransform: 'none', letterSpacing: '0', fontSize: '12px', color: '#888', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={useSecondaryFont}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setUseSecondaryFont(on);
                    if (on) setFontSecondary(font);
                  }}
                  style={{ width: '14px', height: '14px', cursor: 'pointer' }}
                />
                different from primary
              </span>
            </span>
            <select
              value={effectiveSecondaryFont}
              onChange={(e) => setFontSecondary(e.target.value)}
              disabled={!useSecondaryFont}
              onMouseDown={warmUpFontPreviews}
              onFocus={warmUpFontPreviews}
              style={{
                ...selectStyle,
                fontFamily: fontPreviewFamily(effectiveSecondaryFont),
                opacity: useSecondaryFont ? 1 : 0.55,
                cursor: useSecondaryFont ? 'pointer' : 'not-allowed',
              }}
            >
              {renderFontOptions()}
            </select>
          </label>

          {/* Optional Google Fonts download; hidden where the API disallows it */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {canDownloadFonts && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Tooltip label="Optional: bundles the Google Fonts into fonts/ on this server. Not needed when the deployment already ships them (Docker does).">
                  <button
                    type="button"
                    onClick={fetchGoogleFonts}
                    style={{ ...buttonSecondaryStyle, fontSize: '12px', padding: '6px 10px' }}
                    disabled={fontFetching}
                  >
                    {fontFetching ? <Spinner /> : <Download />}
                    {fontFetching ? 'Downloading…' : 'Download Google Fonts'}
                  </button>
                </Tooltip>
                <StatusLine
                  message={fontFetchStatus}
                  style={{ fontSize: '12px', fontWeight: '400' }}
                />
              </div>
            )}
          </div>

          {/* Background + accent share one row. The picker is a popover, so
              opening it never shifts the sidebar. */}
          <div className="colour-grid">
            <ColorField label="Background Color" value={bg} onChange={setBg} />
            <ColorField label="Accent Color" value={accent} onChange={setAccent} />
          </div>

          {/* Color presets extracted from generated images */}
          <div style={{ borderTop: '1px solid #333', paddingTop: '12px', marginTop: '12px' }}>
            <span style={labelTextStyle}>Color Presets from Image</span>
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
              <button onClick={() => applyImagePreset('artist')} style={presetButtonStyle} disabled={isLoading}>
                <Mic />
                Top Artist
              </button>
              <button onClick={() => applyImagePreset('album')} style={presetButtonStyle} disabled={isLoading}>
                <Disc />
                Top Album
              </button>
              <button onClick={() => applyImagePreset('track')} style={presetButtonStyle} disabled={isLoading}>
                <Music />
                Top Track
              </button>
            </div>
          </div>

          {/* Listening time unit */}
          <label style={labelStyle}>
            <span style={labelTextStyle}>Listening Time</span>
            <select value={timeUnits} onChange={(e) => setTimeUnits(e.target.value)} style={selectStyle}>
              <option value="auto">Auto (days + hours)</option>
              <option value="hours">Hours</option>
              <option value="minutes">Minutes</option>
            </select>
          </label>

          {/* Module toggles */}
          <div style={{ borderTop: '1px solid #333', paddingTop: '12px', marginTop: '12px' }}>
            <span style={labelTextStyle}>Modules</span>
            <label style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
              <input
                type="checkbox"
                checked={enableStatistics}
                onChange={(e) => setEnableStatistics(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <span style={{ ...labelTextStyle, textTransform: 'none', fontSize: '14px' }}>Statistics (artists, albums, tracks)</span>
            </label>

            <label style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
              <input
                type="checkbox"
                checked={enableMosaic}
                onChange={(e) => setEnableMosaic(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <span style={{ ...labelTextStyle, textTransform: 'none', fontSize: '14px' }}>Top Artists Mosaic</span>
            </label>

            {/* Mosaic artist count: only meaningful while the mosaic is on, so it
                disappears with the module and returns with the remembered value. */}
            {enableMosaic && (
              <label style={labelStyle}>
                <span style={labelTextStyle}>Top Artists Mosaic Count</span>
                <select value={mosaicArtistCount} onChange={(e) => setMosaicArtistCount(parseInt(e.target.value))} style={selectStyle}>
                  <option value={4}>4 artists</option>
                  <option value={5}>5 artists</option>
                  <option value={8}>8 artists</option>
                </select>
              </label>
            )}

            <label style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
              <input
                type="checkbox"
                checked={enableTopItems}
                onChange={(e) => setEnableTopItems(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <span style={{ ...labelTextStyle, textTransform: 'none', fontSize: '14px' }}>Top Items (artist, album, track)</span>
            </label>

            <span style={{ ...labelTextStyle, display: 'block', marginTop: '14px' }}>More insights</span>
            <span style={{ color: '#8a8a8a', fontSize: '12px', display: 'block', marginTop: '4px' }}>
              Off by default. Genre bars replace the word cloud; modules that no longer fit flow to a second page instead of shrinking the report.
            </span>
            {[
              ['Busiest and quietest day', enableBusiestDay, setEnableBusiestDay],
              ['Longest streak', enableStreak, setEnableStreak],
              ['Top 5 artists share', enableConcentration, setEnableConcentration],
              ['Plays by hour', enableRhythm, setEnableRhythm],
              ['Plays by weekday', enableWeekday, setEnableWeekday],
              ['Genre bars instead of the cloud', enableGenreBars, setEnableGenreBars],
            ].map(([text, checked, set]) => (
              <label
                key={text}
                style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '8px', marginTop: '8px' }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => set(e.target.checked)}
                  style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                />
                <span style={{ ...labelTextStyle, textTransform: 'none', fontSize: '14px' }}>{text}</span>
              </label>
            ))}

            
            <label style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
              <input
                type="checkbox"
                checked={enableWordCloud}
                onChange={(e) => setEnableWordCloud(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <span style={{ ...labelTextStyle, textTransform: 'none', fontSize: '14px' }}>Word Cloud (top tags)</span>
            </label>

            {enableWordCloud && !enableGenreBars && (
              <div>
                <label style={{ ...labelStyle, marginTop: '8px' }}>
                  <span style={{ ...labelTextStyle, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' }}>
                    <span>Tag cloud words</span>
                    <span aria-hidden="true" style={{ color: '#e8d5a3', fontSize: '14px' }}>
                      {wordCloudTagCount}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={LAYOUT_LIMITS.wordCloudTagCountMin}
                    max={LAYOUT_LIMITS.wordCloudTagCountMax}
                    step={1}
                    value={wordCloudTagCount}
                    onChange={(e) => setWordCloudTagCount(Number(e.target.value))}
                    aria-label="Tag cloud words"
                    aria-valuetext={`${wordCloudTagCount} words`}
                    style={{ width: '100%', accentColor: '#e8d5a3' }}
                  />
                </label>
                <label style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                  <input
                    type="checkbox"
                    checked={wordCloudIncludeTags}
                    onChange={(e) => setWordCloudIncludeTags(e.target.checked)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <span style={{ ...labelTextStyle, textTransform: 'none', fontSize: '14px' }}>
                    Also include tags
                  </span>
                </label>
                <span style={{ color: '#8a8a8a', fontSize: '12px', display: 'block', marginTop: '4px' }}>
                  Off: genres only.
                </span>
              </div>
            )}
<Tooltip label="Restore the default fonts, colours and modules">
              <button
                type="button"
                onClick={resetLook}
                style={{ ...buttonSecondaryStyle, fontSize: '13px', padding: '8px 12px', marginTop: '10px' }}
              >
                <Refresh />
                Reset look
              </button>
            </Tooltip>
          </div>

          {/* Text color mode */}
          <label style={labelStyle}>
            <span style={labelTextStyle}>Text Color Mode</span>
            <select value={textColorMode} onChange={(e) => setTextColorMode(e.target.value)} style={selectStyle}>
              <option value="auto">Auto (based on background)</option>
              <option value="light">Light (white text)</option>
              <option value="dark">Dark (black text)</option>
            </select>
          </label>

          {/* Footer text with clear option */}
          <label style={labelStyle}>
            <span style={labelTextStyle}>Footer Text</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                value={footer}
                onChange={(e) => setFooter(e.target.value)}
                style={{ ...inputStyle, flex: 1 }}
                placeholder="Leave empty for no footer"
                aria-label="Footer Text"
              />
              <Tooltip label="Clear footer text">
                <button
                  type="button"
                  onClick={() => setFooter('')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid #333',
                    background: '#2a2a2a',
                    color: '#aaa',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: '600',
                  }}
                  aria-label="Clear footer text"
                >
                  <Close />
                </button>
              </Tooltip>
            </div>
          </label>

          {/* One way to ask for a provider fetch. When the period or account
              changed it is the only action that generates, so the visitor sees
              why it may take a moment before it starts. */}
          {pendingDataChange && (
            <p
              role="status"
              style={{
                ...noteStyle,
                borderLeft: '3px solid #00d9ff',
                margin: 0,
                alignItems: 'center',
              }}
            >
              This change needs fresh data from {sourceLabel}. Fetching it can take a moment.
            </p>
          )}
          <Tooltip label={`Fetch fresh data from ${sourceLabel} and render again`}>
            <button
              type="button"
              onClick={() => generateReport(true)}
              style={pendingDataChange ? buttonStyle : buttonSecondaryStyle}
              disabled={isLoading}
            >
              <Refresh />
              {pendingDataChange ? 'Fetch new data & regenerate' : 'Fetch new data'}
            </button>
          </Tooltip>

          {/* Status: failures are shown by the progress panel, which also
              carries the Retry action, so they are not duplicated here. */}
          <StatusLine message={status?.tone === 'error' ? null : status} style={statusStyle} />
        </div>
      </div>

      {/* Preview panel (right side, 50% width) */}
      <div className="generator-preview" ref={previewRef}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: '600', color: '#aaa', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Preview
            </h2>
            {pendingDataChange && (
              <Tooltip
                label={`The preview was rendered from other data. Fetch ${sourceLabel} data to update it.`}
              >
                <span
                  style={{
                  padding: '2px 8px',
                  borderRadius: '999px',
                  border: '1px solid #00d9ff55',
                  background: '#00d9ff12',
                  color: '#7fe6ff',
                  fontSize: '11px',
                  fontWeight: '600',
                  letterSpacing: '0.3px',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
                >
                  Out of date
                </span>
              </Tooltip>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <Tooltip label={imageUrl ? 'Copy image to clipboard' : 'Generate an image first'}>
              <button
                type="button"
                onClick={copyReportImage}
                aria-disabled={!imageUrl || isLoading}
                style={{
                  ...buttonSecondaryStyle,
                  fontSize: '13px',
                  padding: '8px 12px',
                  opacity: imageUrl && !isLoading ? 1 : 0.5,
                  cursor: imageUrl && !isLoading ? 'pointer' : 'not-allowed',
                }}
            >
                <Copy />
                Copy
              </button>
            </Tooltip>
            <Tooltip label={imageUrl ? 'Download image (PNG)' : 'Generate an image first'}>
              <a
                href={imageUrl ? reportDownloadUrl(pageImageUrl) : undefined}
                download={reportFilename(new Date(), page, pageCount)}
                onClick={(event) => {
                  if (!imageUrl || isLoading) {
                    event.preventDefault();
                    return;
                  }
                  setCopyStatus(statusMessage('success', 'PNG downloaded'));
                  setTimeout(() => setCopyStatus(null), 4000);
                }}
                aria-disabled={!imageUrl || isLoading}
                style={{
                  ...buttonStyle,
                  textDecoration: 'none',
                  fontSize: '13px',
                  padding: '8px 12px',
                  opacity: imageUrl && !isLoading ? 1 : 0.5,
                  cursor: imageUrl && !isLoading ? 'pointer' : 'not-allowed',
                }}
              >
                <Download />
                Download
              </a>
            </Tooltip>
          </div>
        </div>
        {/* Share row — only with a rendered report */}
        {imageUrl && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <span style={{ ...labelTextStyle, fontSize: '11px' }}>Share</span>
            {canNativeShare && (
              <Tooltip label="Share the PNG with another app">
                <button
                  type="button"
                  onClick={shareNative}
                  disabled={isLoading}
                  style={{ ...buttonSecondaryStyle, fontSize: '13px', padding: '8px 12px' }}
                >
                  <Share />
                  Share
                </button>
              </Tooltip>
            )}
            <Tooltip label="Share the PNG through the system share sheet and pick Instagram">
              <button
                type="button"
                onClick={shareToInstagram}
                disabled={isLoading}
                style={{ ...buttonSecondaryStyle, fontSize: '13px', padding: '8px 12px' }}
              >
                <Instagram />
                Instagram Story
              </button>
            </Tooltip>
            <Tooltip label="Open the X post dialog">
              <button
                type="button"
                onClick={shareToX}
                disabled={isLoading}
                style={{ ...buttonSecondaryStyle, fontSize: '13px', padding: '8px 12px' }}
              >
                <X />
                Post on X
              </button>
            </Tooltip>
          </div>
        )}
        {/* /stats reads the same cached report, so the link only makes sense
            once something has been rendered in this browser. */}
        {imageUrl && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <Tooltip label="Charts and top lists for the report you just generated">
              <Link
                href="/stats"
                style={{
                  ...buttonSecondaryStyle,
                  fontSize: '13px',
                  padding: '8px 12px',
                  textDecoration: 'none',
                }}
              >
                <Chart />
                Statistics
              </Link>
            </Tooltip>
          </div>
        )}
        {copyStatus && (
          <StatusLine message={copyStatus} style={{ fontSize: '13px', fontWeight: '500' }} />
        )}
        {/* Screen readers hear start and finish, never every elapsed tick. */}
        <div className="sr-only" aria-live="polite">
          {phase === RENDER_PHASE.checking
            ? 'Checking the account'
            : phase === RENDER_PHASE.rendering
              ? 'Rendering your report'
              : phase === RENDER_PHASE.queued
                ? 'Waiting for a render slot'
                : phase === RENDER_PHASE.success
                  ? 'Report ready'
                  : phase === RENDER_PHASE.error
                    ? 'Render failed'
                    : pendingDataChange
                      ? `This change needs fresh data from ${sourceLabel}`
                      : ''}
        </div>

        <RenderProgress
          phase={phase}
          elapsedMs={elapsedMs}
          hint={queuedChange ? 'Waiting for the latest settings…' : progressHint(hintIndex)}
          retryAfterSeconds={retryAfterSeconds}
          error={status?.tone === 'error' ? status.text : ''}
          onRetry={() => generateReport(true)}
        />

        {/* A report longer than one page: the arrows switch pages, and the note
            says how to get back to a single page. */}
        {imageUrl && pageCount > 1 && (
          <>
            <div
              role="group"
              aria-label="Report pages"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}
            >
              <button
                type="button"
                onClick={() => setPage((current) => stepReportPage(current, -1, pageCount))}
                disabled={page <= 1}
                aria-label="Previous page"
                style={{
                  ...buttonSecondaryStyle,
                  fontSize: '13px',
                  padding: '6px 12px',
                  opacity: page <= 1 ? 0.4 : 1,
                  cursor: page <= 1 ? 'not-allowed' : 'pointer',
                }}
              >
                ‹
              </button>
              <span style={{ fontSize: '13px', color: '#aaa', fontVariantNumeric: 'tabular-nums' }}>
                {reportPageLabel(page, pageCount)}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => stepReportPage(current, 1, pageCount))}
                disabled={page >= pageCount}
                aria-label="Next page"
                style={{
                  ...buttonSecondaryStyle,
                  fontSize: '13px',
                  padding: '6px 12px',
                  opacity: page >= pageCount ? 0.4 : 1,
                  cursor: page >= pageCount ? 'not-allowed' : 'pointer',
                }}
              >
                ›
              </button>
            </div>
            <div role="status" style={{ fontSize: '13px', color: '#aaa', textAlign: 'center' }}>
              This report needs {pageCount} pages — uncheck a module to keep it on one page.
            </div>
          </>
        )}

        <div
          className="generator-preview-canvas"
          // Arrow keys page through the preview whenever it has focus.
          tabIndex={imageUrl && pageCount > 1 ? 0 : undefined}
          onKeyDown={(event) => {
            if (pageCount <= 1) return;
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              setPage((current) => stepReportPage(current, -1, pageCount));
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              setPage((current) => stepReportPage(current, 1, pageCount));
            }
          }}
        >
          {imageUrl ? (
            <img
              key={`${imageVersion}-${clampReportPage(page, pageCount)}`}
              src={pageImageUrl}
              alt={`Generated report preview, page ${clampReportPage(page, pageCount)} of ${pageCount}`}
            />
          ) : (
            <span style={{ color: '#555', fontSize: '14px' }}>
              {credState === 'ok'
                ? 'No preview yet'
                : source === 'lastfm'
                  ? 'Add your Last.fm username and API key to see your report'
                  : importSource
                    ? 'Import your Spotify export to see your report'
                    : `Add your ${sourceLabel} username to see your report`}
            </span>
          )}
        </div>
      </div>
    </div>
    <MiniPreview
      phase={phase}
      elapsedMs={elapsedMs}
      imageUrl={pageImageUrl}
      error={status?.tone === 'error' ? status.text : ''}
      previewRef={previewRef}
    />
    <SiteFooter compact />
    </>
  );
}
