# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Discovery suggestions on `/stats` and in the wrapped deck.** A
  **Beyond your rotation** card suggests an artist you barely played, an album
  and a track absent from the range, from public ListenBrainz similarity and
  collaborative-filtering data plus Deezer releases (Last.fm hides the block).
  The deck gains an eleventh slide with the same suggestions and an honest
  "not plays" disclaimer. Every lookup is optional, token-free, disk-cached and
  capped to one short attempt; a failing slot is dropped. Stats cache version 3
  and deck version 5 refetch older entries once.
- **A richer yearly wrapped deck with a year-in-numbers slide.** The deck now
  opens with a standalone summary — plays, listening time, unique
  artists/albums/tracks, an eight-artist mosaic, the top artist/album/track and
  the year's tags — and its month slide draws listening time and different
  artists per month next to the plays chart. Records add the busiest week. The
  cover, records and closing type are larger. The template moved to
  `lib/wrapped-template.js` (`buildWrappedTypst`, with `WRAPPED_SLIDE_COUNT`
  taken from its slide list) and `npm run wrapped:fixture` renders a synthetic
  year through it, failing when a slide spills. Ten slides; the deck version
  bump refetches old caches once.
- **An "also include tags" switch for the tag cloud.** ListenBrainz keeps
  `/stats`, the genre bars and the wrapped deck on the official genre vocabulary,
  but the adapters now also expose `getTagPool()` and the monthly cloud includes
  the non-genre MusicBrainz tags by default (`topTagsExtra` in `report.json`,
  `REPORT_WORDCLOUD_INCLUDE_TAGS`, and an **Also include tags** checkbox that
  starts checked; untick it for genres only). Last.fm uses its artist tags as the
  pool.
- **A ranked genre list on `/stats`, with every name linked.** `/stats` replaces
  the unreadable HTML tag cloud with ordered rows — rank, tag, a weight bar and
  the count — and each name in the ranking and in the genre bars opens its
  MusicBrainz tag page in a new tab.
- **primaviz charts in the yearly wrapped deck and matching `/stats`
  visualizations.** The months slide is now a primaviz `bar-chart`, the genres
  slide a `horizontal-bar-chart` plus the tag cloud, and the listening-clock
  slide a weekday × hour `heatmap` and a `calendar-heatmap` of the year (all
  pinned to `@preview/primaviz:0.12.1` and themed from the report colours).
  `/stats` adds a top-5 artist donut, squarified artist and album treemaps whose
  tiles show the artist or album artwork under a scrim with light labels (and
  keep the colour tile when no artwork exists), a
  previous-vs-current dumbbell, a 10×10 active-days waffle and spark bars in the
  top tables. The new wrapped summary field `hourWeekday` and the deck version
  bump make old wrapped caches refetch once.
- **`/stats` is a standalone analytics module.** The page now has its own
  account form (ListenBrainz, or Last.fm with a Pro key) and a **Fetch this
  period** action, so a first-time visitor can go from a month, a whole year or
  a custom range to charts without opening the generator. `POST /api/stats`
  (and a bookmarkable `GET` when Turnstile is off) reads through the existing
  source adapters, enforces a 400-day cap, computes the equal-length previous
  range for comparisons and caches aggregates only under
  `generated/stats/<sha256>.json` plus `generated/runs/<runId>/stats/`. The
  monthly view adds cumulative plays, an hour×weekday matrix, best/worst day,
  top-5 concentration, artwork in the top tables and genre bars; a whole-year
  range adds the 12-month trend, year records, genre evolution, new artists and
  the previous-year comparison. CSV tables, SVG charts, a client-side SVG→PNG
  download and a copy-link action are served by `/api/stats-export` from the
  run-scoped cache (falling back to `report.json` for the monthly view). Cold
  year fetches show an elapsed clock and honest stage hints; cached periods
  answer from disk with no network.
- **An interactive artwork-colour demo on the landing page.** Three synthetic
  `mixtape.fm` months (5- and 8-artist mosaics, different font pairings and
  backgrounds) are each rendered in three accent variants by
  `scripts/showcase/build.mjs`, using the shared manifest in
  `web/lib/showcase-demo.js`. `web/components/ArtworkDemo.jsx` cross-fades the
  pre-rendered WebP images when a swatch is chosen (instant under
  `prefers-reduced-motion`), with keyboard-reachable `aria-pressed` swatches and
  alt text naming the fictional artist, album and accent. The nine renders and
  nine swatches add ~134 KB below the fold and stay lazy-loaded.
- **A richer yearly wrapped deck.** `/wrapped` renders nine 1080×1920 slides
  instead of seven text-only ones: a cover collage of the top four artist
  portraits, top artists with portraits and their share of the year, a 4×3 grid
  of album covers, tracks with album-cover thumbnails, genre bars plus the same
  tag cloud the monthly report draws, month-by-month bars, hour and weekday
  strips with a day-by-day heatmap of the year, a records slide (busiest day,
  longest streak, active days, top-5 share, plays per active day, listening
  time) and a standalone closing card. Album covers and track thumbnails come
  from the artwork the listens already carry, with provider and artist
  fallbacks. `lib/wrapped.js` also returns the estimated listening time, active
  days, busiest day, hour/weekday distributions and a dense daily series; the
  cached deck `report.json` carries a `deckVersion`, so an older cache is
  refetched once, and the render fails instead of silently shifting slide
  numbers when a slide overflows its page. The page labels each slide and adds
  **Download all**.
- **Import guidance inside both generators.** A shared "Where do my listens come
  from? Import your history" disclosure now sits under the source selector on
  `/app` and `/wrapped`: Last.fm → ListenBrainz in three steps, Spotify via the
  ListenBrainz connection or an Extended Streaming History upload (or via
  Last.fm), and the duplicate-listen warning, with a link to the new
  step-by-step FAQ section (`web/components/ImportNote.jsx`, `docs/faq.md`,
  `docs/getting-started.md`).
- **A phone-sized render status card.** On viewports up to 1080 px the preview
  column sits below the form, so a running render or a finished report was
  invisible. A floating card in the corner now shows the phase with elapsed time
  (`Rendering… 42s`), the finished thumbnail with a **Ready** badge, or the error,
  and tapping it scrolls to the real preview (instantly under
  `prefers-reduced-motion`); a small × dismisses it until the next render. It
  hides while the preview is on screen (IntersectionObserver) and is never shown
  on desktop (`web/components/MiniPreview.jsx`, `web/lib/mini-preview.js`).
- **Tag cloud word count.** `REPORT_WORDCLOUD_TAG_COUNT` (and a sidebar slider
  visible only while *Word Cloud* is on) draws 1–30 words, default 30, instead
  of the fixed 20. The cloud flows across the full content width, its font range
  (24–72 pt) narrows as the count grows, and the ListenBrainz tag pool now
  samples 40 artists (`lib/wordcloud.js`, `web/lib/layout.js`).
- **The mosaic count control only appears with the mosaic.** Unchecking *Top
  Artists Mosaic* hides the artist-count select (and the word-count slider hides
  with its module) instead of leaving a disabled control in the form; the chosen
  values are remembered for when the module comes back.
- **Six optional report modules**, off by default so existing reports are
  unchanged: `REPORT_ENABLE_BUSIEST_DAY` (busiest and quietest active day),
  `REPORT_ENABLE_STREAK` (longest run of days with a play),
  `REPORT_ENABLE_CONCENTRATION` (share of plays held by the top five artists),
  `REPORT_ENABLE_RHYTHM` (24-hour strip), `REPORT_ENABLE_WEEKDAY` (Monday-first
  strip) and `REPORT_ENABLE_GENRE_BARS` (horizontal tag bars that replace the
  cloud). All six have sidebar checkboxes and survive a reload. The aggregates
  live in `lib/rhythm.js`, are stored in `report.json` for `/stats`, and are
  bucketed in local time. A documented density rule keeps the report on one
  page: compact rows, the cloud capped while modules are on, and the mosaic
  reduced to one row from the second module.
- **Designed link previews.** Every shared link now unfurls into a 1200×630
  card (brand wordmark, tagline and a crop of a real report) instead of an empty
  preview: `web/public/opengraph-image.png` is referenced from
  `openGraph.images` and `twitter.images` with width, height and alt text, and
  `metadataBase` keeps the URLs absolute when `NEXT_PUBLIC_SITE_URL` is set.
  `web/public/icon-512.png` and `web/public/apple-icon.png` give browsers and
  home screens a crisp PNG icon without dropping `icon.svg`. The assets are
  rendered from the brand vectors by `npm run social`
  (`scripts/build-social-assets.mjs`, `scripts/social/*.typ`) and stay under
  300 KB.
- **Select months** switch on the period picker, so phones and tablets can pick
  more than one month without a modifier key: while it is on, a tap adds or
  removes that month and the range spans the first and last selected month.
  Turning it off keeps the range, and Shift/Ctrl/Cmd extend still works on a
  keyboard. The same control is on the `/stats` period picker, and the hint no
  longer tells touch users to Shift-click (`web/components/MonthPicker.jsx`,
  `toggleMonthInMultiSelect` in `web/lib/months.js`).
- **Listening-time unit** for the report. `REPORT_TIME_UNITS` (and a sidebar
  select) chooses **auto** (the existing `3 days, 21 hours` wording), **hours**
  (`1 234 h`, one decimal below ten) or **minutes** (`74 040 min`). The value is
  the sum of `durationMs` when the provider supplies track durations and falls
  back to 3.5 minutes per listen otherwise; the image appends a small *estimated*
  label only for the part that was assumed (`lib/duration.js`).
- **Yearly wrapped** (`/wrapped`): a deck of seven 1080×1920 slides for a whole
  year — overview, top artists, top albums, top tracks, genres, rhythm
  (busiest month, longest streak, peak hour, 12-month strip) and a closing card.
  It reuses the monthly typography and colour settings, fetches one listen set
  per year (cached per browser and year), and exports a multi-page PDF plus one
  PNG per slide. `REPORT_PERIOD=year` / `REPORT_YEAR` do the same from the CLI.
- The landing page now shows **real report renders** instead of CSS mockups: the
  hero phone frame holds an actual 1080×1920 report, the anatomy section uses
  crops of the real mosaic, statistics row and tag cloud, and a gallery shows the
  same fictional month in three looks. `scripts/showcase/build.mjs`
  (`npm run showcase`) renders the fictional fixture and crops the committed
  WebP files in `web/public/showcase/`, so the pictures are reproducible and
  never contain anyone's listening history.
- `/stats` now has a **period picker**: month tiles for the last twelve complete
  months, a whole-year select and a custom range form. The selection lives in the
  URL (`/stats?from=…&to=…`), so a view can be bookmarked and shared, and a tile
  dot marks the month range already cached in this browser. A range that is not
  the cached report shows an explicit notice with a link to generate it instead
  of inventing numbers (fetching arbitrary periods is the next analytics phase).
  The view model now reports local calendar dates, so the URL range compares
  equal to the cached `monthRange` in every timezone.
- `/privacy` and `/terms` describe what the public instance stores and the
  fair-use rules, and every footer (landing, generator, statistics) links to
  them. `scripts/export-landing.js` copies both pages into the Cloudflare Pages
  bundle, so the links work on the static host too.
- `/api/generate` accepts an optional Cloudflare Turnstile token. The widget is
  rendered only when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set at build time and
  the server enforces it only when `TURNSTILE_SECRET_KEY` is set, so local and
  single-user deployments are unchanged.
- Renders emit two structured JSON log lines (`web/lib/log.js`) with the source,
  duration, status and superseded flag; credentials and usernames are dropped
  before writing. `/api/health` now reports the last hour of renders (count,
  failure rate, p95 duration) from `web/lib/metrics.js`.
- The period picker is now a grid of **month tiles** for the last twelve complete
  months, newest first: clicking one selects that whole month and regenerates the
  report, Shift/Ctrl/Cmd-clicking a second tile extends to a contiguous range
  (`from` = first day of the earliest month, `to` = last day of the latest), and
  clicking the only selected tile returns to the default previous month. Tiles are
  keyboard reachable (arrows, Home/End, Enter/Space), announce their state, mark
  months this browser already has cached, and map to the unchanged `from`/`to`
  payload. The manual inputs moved behind an **Advanced** disclosure and stay in
  sync. Pure helpers live in `web/lib/months.js` with unit tests; the cached-month
  marker comes from the server-rendered `/app` page (the caller's own run only),
  so no extra network call is made.
- The generator remembers the last look per browser, keyed by the current report
  period (`sr_layout_v1`): fonts, colours, footer, display name, module toggles,
  mosaic count, text-colour mode and the custom range are restored on load, and a
  month rollover starts from the defaults again. Every restored value is validated
  (hex colours, known enumerations, date order), a corrupted entry is cleared, and
  storage failures are tolerated like the credentials code. **Reset look** clears
  the key and restores the defaults. Credentials are never stored under this key.
- The **Background Color** and **Accent Color** controls share one row at every
  width down to 320 px. Each is a swatch that opens a `react-colorful` popover
  (saturation/value area + hue slider) and a hex field that can be typed into;
  the popover closes on Escape or an outside click, returns focus to the swatch
  and is absolutely positioned, so opening it never shifts the sidebar. The
  measured bundle delta is ~10.0 kB raw / ~3.6 kB gzip. Image presets still set
  both colours.
- A persistent **role="note"** block above the source selector states the
  onboarding trade-off before a source is chosen: ListenBrainz needs only a
  username, while since 1 December 2026 a Last.fm API key requires a Last.fm Pro
  subscription. It links to the Last.fm key page and the ListenBrainz import page;
  the paragraphs below the fields are now one-liners so the warning is not
  repeated twice on the same screen.
- A real **progress panel** while a report renders: animated indicator with an
  elapsed timer, rotating honest hints (the server returns one response per
  render, so no fake stages), a "still working" line after 30 s with **Retry**
  and a `/api/health` link, and the wait from `Retry-After` when the render queue
  is full. The panel keeps the previous preview visible, the canvas keeps its
  9:16 reservation so nothing jumps, and a `role="status" aria-live="polite"`
  region announces start and finish only. The phase lives in
  `web/lib/render-phase.js` (`idle → checking → rendering → queued | success |
  error`) and is unit tested.
- Pressing **Enter** in the username field starts the same flow as
  **Check & Generate**, and the Last.fm API-key field does the same while that
  source is selected. The shared predicate (`web/lib/generator-form.js`) mirrors
  the button's disabled state, so Enter is a no-op while a check or render is
  already running and keyboard focus stays in the field.
- A **Statistics** link in the generator preview panel (below the share actions,
  shown once a report has been rendered) and a link in the landing page's
  "What actually lands in the image" section, so `/stats` is no longer an
  orphan route. The link uses a new `Chart` glyph from
  `web/components/icons.jsx`; no navigation shell or router change.
- Landing page built with the App Router: hero, feature grid, report anatomy,
  how-it-works steps and **Get Started** CTAs, with Open Graph metadata.
- Generator moved to `/app`; `web/pages/index.js` became
  `web/components/Generator.jsx`.
- `REPORT_DISPLAY_NAME` (UI: "Display Name") overrides the username printed in
  the report header, so a report can be labelled without changing the Last.fm
  account. The value is escaped before it is inserted into the Typst template.
- Share row in the preview panel: native share, Instagram Story and an X intent,
  with URL construction covered by `npm --prefix web test`.
- `npm run landing:export` builds a static landing bundle (`web-landing/dist`)
  for Cloudflare Pages, and `.github/workflows/pages.yml` deploys it when the
  Cloudflare secrets are configured. `NEXT_PUBLIC_APP_URL` and
  `NEXT_PUBLIC_SITE_URL` point the page at the generator and set absolute
  canonical/Open Graph URLs.
- CI pipeline: dependency install, JavaScript syntax checks, Next.js build, sample
  report render and a full-history secret scan.
- CD pipeline: container image published to GHCR and deployed to the server with
  a health check.
- `GET /api/health` endpoint for container and uptime monitoring.
- `docs/` folder with getting started, development, architecture, deployment,
  Cloudflare Tunnel, FAQ and roadmap guides.
- `web/lib/render-queue.js` is a real FIFO render queue: `RENDER_MAX_CONCURRENCY`
  (default 1) bounds parallel runs, `RENDER_MAX_QUEUE` (default 4) rejects extra
  requests with `429` and a `Retry-After` header, and `RENDER_TIMEOUT_MS`
  (default 120000) kills a child that overruns. A new request supersedes only a
  *pending* job of the same run, so another visitor's queued render is never
  cancelled. `queueStats()` feeds `/api/health`.
- `web/lib/retention.js` sweeps `generated/runs/<runId>/` directories older than
  `REPORT_RUN_TTL_HOURS` (default 24, `0` disables) based on directory mtime, at
  most once every 10 minutes, triggered by `/api/generate` and
  `/api/report-image` and never deleting the caller's run.
- `web/lib/storage.js` resolves every run artefact (`report.png`, `report.json`,
  `run.json`, `assets/`, top artist/album/track images) from the run id alone.
  The read handlers and `/api/generate` go through it; the `local` driver is the
  only implementation, leaving room for object storage.
- `GET /api/health` now also returns `queue: { running, pending, maxConcurrency }`
  and `storage: { driver: 'local' }`.
- `npm --prefix web test` covers the queue (cap → `429`, FIFO order, same-run
  supersede, timeout) and the retention sweep (expired directories only, current
  run kept, TTL `0` disables).
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` and a changelog.
- Issue templates, pull request template, Dependabot and CodeQL configuration.
- `deploy/docker-compose.yml` example for self-hosting behind Cloudflare Tunnel.
- `lib/sources/` adapter layer: provider calls, retries and `User-Agent` live in
  `lib/sources/http.js`, and `lib/sources/lastfm.js` implements the Last.fm
  adapter behind `createSource()`.
- `lib/aggregate.js` derives every statistic from a normalised listen list;
  `lib/listens.js` defines that model and its artist/album/track keys.
- `lib/sources/listenbrainz.js`: ListenBrainz as the primary data source —
  `listens` paged on `max_ts`, `listen-count`, Cover Art Archive artwork, Deezer
  artist pictures and MusicBrainz genres/tags (throttled and cached).
- `lib/sources/cache.js` caches public metadata (Deezer, MusicBrainz) under
  `REPORT_CACHE_DIR` (default `.cache/`).
- `npm test` runs `node:test` unit tests for the generator helpers (also part of
  CI as the **Unit tests** step).
- **Statistics page** at `/stats`: a server component that charts the report
  already cached for the browser (`sr_run` cookie) without a second
  ListenBrainz/Last.fm request — totals, listening-time estimate, plays-per-day
  heatmap, hour and weekday distributions, weighted tags, and top
  artists/albums/tracks tables with their share of the month. Aggregation lives
  in `web/lib/stats.js` and is covered by `npm --prefix web test`; no chart
  library is added.

### Changed

- **The landing artwork demo runs on a real report.** `web/lib/showcase-demo.js`
  now describes three real months (September–November 2026) and, per month, the
  three albums whose covers drive the background and the accent through
  `web/lib/palette.js`; the swatches are the real covers. `scripts/showcase/build.mjs`
  resolves each cover (the month report's own artwork, then Cover Art Archive,
  then the generator's Deezer fallback), fails when a recomputed palette drifts
  from the manifest, and skips the demo when the real month fixtures are absent.
  Every file in `web/public/showcase/` was re-rendered after the tag-cloud rework
  (crop offsets re-checked; ~285 KB hero/crops/gallery and ~185 KB demo), the
  page alt text now carries the new numbers and tags, and the social PNGs were
  regenerated (`npm run social`).
- **Styled tooltips instead of native `title` hints.** Interactive hints on
  `/app` and the shared controls now use one `web/components/Tooltip.jsx`
  component built on `@floating-ui/dom`: it opens on hover, focus and touch
  long-press, closes on Escape or a pointer down outside, wires
  `aria-describedby`/`role="tooltip"`, flips and shifts at the viewport edge,
  and wraps long text without moving the layout. The static heatmap and tag
  titles on `/stats` were removed because their values are already exposed as
  text (the day list and the visible tag counts).
- **Larger supporting type in the report and the yearly deck.** Text that used
  to be 12–19 pt is now at least 20 pt in the wrapped deck (labels, captions,
  footers, month/hour/weekday labels, record cards) and at least 18 pt in the
  optional monthly modules (insight cards, strip labels, genre bars). The
  monthly report still renders as one page with every optional module enabled,
  and the deck still renders exactly nine slides.
- **The landing showcase is now real output.** The committed
  `web/public/showcase/*.webp` pictures are renders of a real November 2026
  report — real artwork, artists and numbers — with the username replaced by the
  neutral alias `mixtape.fm`. `scripts/showcase/build.mjs --from <dir>` renders an
  existing `report.json` plus its `assets/`, rewrites `userInfo.username` to the
  alias and passes `REPORT_DISPLAY_NAME` to every render (default, serif, mono);
  the synthetic fixture stays as a network-free fallback. Only the WebP files are
  committed, the real report lives in the git-ignored
  `scripts/showcase/.real/`, and the procedure plus a privacy checklist are in
  `web/public/showcase/README.md`.

- **A period or account change asks before it fetches.** The generator used to
  refetch from the provider silently 500 ms after every change, including a
  month tile or the account itself. Now only presentation changes (fonts,
  colours, modules, word count, footer, display name) re-render the cached
  report automatically; a change to the period or account marks the preview
  **out of date**, shows "This change needs fresh data from ListenBrainz.
  Fetching it can take a moment." (announced through `role="status"`) and waits
  for the single **Fetch new data & regenerate** action, which replaces the old
  Force Fetch button. The decision lives in the tested
  `requiresDataFetch()`/`dataSignature()` helpers in `web/lib/generate.js`.

- **Go-live checklist** in `docs/deployment.md`, mapping every
  public-launch item (HTTPS/HSTS, cache bypass, rate limits, Turnstile, uptime
  alerting, legal pages, secret rotation and a rollback rehearsal) to the code
  that ships it or to the owner-only step that remains.

- **Brand refresh** for the mark and the wordmark: the "r" got a rounder shoulder,
  the accent dot became a small cyan record (filled centre plus a thin ring) and
  the "o" of "Story" in `wordmark.svg` is now a vinyl record with the same outer
  diameter, so the letter spacing is unchanged. The monogram and the favicon keep
  the same geometry; every file stays paths-only and under 2 KB.

- The web UI uses one hand-written inline SVG icon set
  (`web/components/icons.jsx`) instead of emoji: `Copy`, `Download`, `Share`,
  `Instagram`, `X`, `Refresh`, `Search`, `Check`, `Eye`/`EyeOff`, `Mic`, `Disc`,
  `Music`, `Alert`, `Spinner`, `Close` and `ExternalLink`. Every glyph sits on a
  24×24 grid with 1.5 px strokes, inherits `currentColor` and is sized in `em`,
  so it matches the surrounding type and contrast on all platforms. Status
  messages render as icon + text with explicit `success`/`error`/`progress`
  tones (`#a8d5ba` / `#ff6b6b` / `#ffd700`) instead of `✅` / `❌` / `⏳`, and the
  show/hide API key control gained an `aria-label` and `aria-pressed`. The
  rendered report is unchanged — Typst keeps its `fontawesome` icons.
- Documentation refers to the UI controls by their visible text label
  (**Copy**, **Download**, **Download Google Fonts**) instead of quoting the
  emoji that #37 removed.
- **ListenBrainz is now the default source** (`REPORT_SOURCE=listenbrainz`) and
  needs only `LISTENBRAINZ_USERNAME` — no API key. Last.fm stays selectable as a
  legacy source (`REPORT_SOURCE=lastfm`) and is marked as such in the web UI.
- Since 1 December 2026 a Last.fm API key requires a Last.fm Pro subscription;
  blocked reads answer HTTP 403 with error code 33 and the generator now explains
  that instead of failing with a generic HTTP error.
- The generator no longer talks to Last.fm directly: `index.js` resolves a source
  through `lib/sources/index.js`.
- The generator screen has a source selector (ListenBrainz default, Last.fm
  legacy). The API key field only appears for Last.fm, and remembered accounts
  are stored per source.
- `/api/validate` and `/api/generate` accept `source` and only require an API key
  for Last.fm; a cached report is invalidated when the source or username
  changes.
- Per-run credentials are now `REPORT_USERNAME` / `REPORT_API_KEY`; the
  `REPORT_LASTFM_USERNAME` / `REPORT_LASTFM_API_KEY` variables are still accepted
  but deprecated.
- `generated/report.json` stores `source` and the normalised `listens` array
  instead of the raw Last.fm `recentTracks` and `apiPayload` snapshots.
- Artists, albums and tracks are grouped by MusicBrainz id when the provider
  supplies one, so "A" and "A feat. B" no longer split into two entries.
- The mosaic downloads artwork through a single request per artist (it used to
  fetch every image twice) and covers up to 10 artists to match
  `REPORT_MOSAIC_ARTIST_COUNT`.
- `GET /api/health` and `GET /api/report-image` are served by App Router route
  handlers; the Pages Router versions were removed.
- The rest of the Pages Router is gone: the generator page is
  `web/app/app/page.jsx` and the `generate`, `validate`, `fonts`, `fetch-fonts`,
  `report-assets` and `report-images` handlers are `route.js` files under
  `web/app/api/`. `web/pages/` no longer exists.
- The generator screen has a responsive layout: a 320–460 px settings column, a
  preview column capped at a readable width with a 9:16 canvas, and a single
  column below 1080 px. The grid and breakpoints live in `web/app/globals.css`
  (`generator-shell`, `generator-panel`, `generator-preview*`) because inline
  styles cannot express media queries.
- All comments, documentation and UI strings are now in English.
- `README.md` rewritten around quick start and the documentation index.
- `npm run start:force` replaces the invalid `start force` script name.
- `package.json` declares Node.js `>=20`, repository metadata and keywords.

### Removed

- The **🔗 Copy link** action in the preview panel. It copied the generator URL
  (`/app`), not the rendered report, and could silently do nothing when the
  clipboard was unavailable. A link that actually shows a report needs
  per-report hosting (issue #23).

### Fixed

- **The Top tags label is no longer clipped and the cloud fills the row evenly.**
  The negative gap under the label pulled the cloud container (which paints the
  page background) over the label's line box, so the descender of the `g` was
  cut. The label now keeps its own line, the gap only takes back the empty
  descent half of that line box, and the spacer above the section gives the
  height back. The monthly story also asks for a 28–92pt range instead of
  24–72pt: primaviz sizes the words by fitting the canvas, and the wider range
  makes the spiral reach both edges, so the cloud is centred (measured left and
  right margins 12pt and 8pt instead of 42pt and 104pt) with larger type.
- **The tag cloud keeps one accent hue at the legibility floor.** With a darker
  artwork accent (the November top track: `#a67e73` on `#0a0908`) the OKLCH ramp
  dipped below primaviz' 3:1 threshold, and `legible()` lifted the rare words
  toward white, so the cloud showed two colours. `buildCloudPalette()` now clamps
  every colour to 3.05:1 in the same hue and keeps a 0.03 chroma floor, so
  `legible()` leaves the palette alone; `Text Color Mode` is unrelated.
- **The tag cloud fills the row and fades like the first version.** The fixed
  160pt block kept the spiral in a narrow band, and the single `color:` painted
  every word the same accent. The monthly story now draws the cloud with
  `height: auto` and the old negative gap under **Top tags**, so it takes the
  rest of the row, and passes `color: auto` with an OKLCH palette from
  `buildCloudPalette()`: the lightness falls and the chroma is damped toward the
  background, so rare tags are a dark warm neutral instead of saturated yellow.
  The wrapped genres slide keeps its fixed 160pt.
- **The tag cloud spans the full content width again.** The spiral was drawn
  with a 14–40pt range inside the fixed 160pt block, which bunched the words
  into an oval in the middle of the page. `generateTagCloud()` restores the
  original 24–72pt range, so the words spread edge to edge like the first README
  screenshot while every requested tag still fits.
- **Month labels sit under their bars on the wrapped months slide.** The bars,
  counts and month names were three separate grids with `auto` columns, so each
  column took the width of its own content and the labels drifted away from the
  bars. All three now share twelve equal `1fr` columns and the bars fill their
  column.
- **The tag cloud is a primaviz word cloud again.** The monthly report and the
  wrapped genres slide now render `@preview/primaviz:0.12.1` `word-cloud`
  instead of the text flow that replaced it. The new release shrinks the whole
  cloud down to the smallest legible size before dropping a word, so every
  requested tag stays and the heaviest tags keep the accent colour.
- **A failed request shows a readable error instead of a JSON parse exception.**
  When the server (or a proxy in front of it) answered with an HTML error page,
  `resp.json()` threw and the panel printed `JSON.parse: unexpected character…`
  while the real failure stayed hidden. `web/lib/http-json.js` reads the body
  once and reports "The server could not complete the request (HTTP 500). Check
  the server status.", the JSON API routes are wrapped by
  `web/lib/route-error.js` so an unexpected exception answers `{ ok: false }`
  instead of an HTML page, and every `fetch` in `Generator.jsx` and
  `Wrapped.jsx` goes through the helper.
- **The "needs fresh data" notice clears when the render ends.** It was only
  reset on the success path, so a server error or a preview that failed to load
  left the notice and the "out of date" pill behind. The terminal state of the
  newest request now clears both, and a failed period change reports only the
  progress panel.
- **Changing a module no longer re-downloads the month.** `decideForceFetch()`
  forced a provider fetch whenever `from`/`to` were present, which the client
  always sends for a month tile. It now compares them with the range stored in
  the run's `run.json`, so only an account, source or period change fetches
  again; colours, fonts and modules re-render the cached `report.json`
  (`web/lib/generate.js`, `web/app/api/generate/route.js`).
- **Rapid option changes end on the last setting.** The replay after a running
  render reused the stale closure of the request that happened to be in flight,
  so the preview could show an earlier colour or module combination; a queued
  `429` was also terminal. A ref now holds the newest `generateReport`, the
  previous `/api/generate` is aborted when a newer change arrives, and a full
  queue is retried (bounded) while the panel says it is waiting for the latest
  settings (`web/components/Generator.jsx`).
- **The font count and the Google Fonts button are honest.** A successful
  download never refreshed the list (the `?refresh=1` call needs
  `ALLOW_FONT_REFRESH`), and "25 of 66 fonts are renderable" read like an error.
  The font cache now lives in `web/lib/fonts-cache.js`, `/api/fetch-fonts`
  clears it on success, `/api/fonts` reports `canDownload`/`canRefresh`, and the
  UI shows "N fonts available on this server" and only offers the download
  button where the instance allows it.

- **The listening time prints without the "estimated" suffix.** The header line
  under the scrobble count now shows only the duration (`3 days, 20 hours`);
  `summarizeListeningTime()` and `listeningTimeEstimated` stay in the data model
  and `/stats` still explains the 3.5-minute estimate.
- **The tag cloud fills the page and keeps every word.** The cloud used to be a
  spiral in a 130–140 pt band: most of the requested words were silently dropped
  and the cluster sat in the middle of the page. It is now a weighted flow that
  spans the full content width, shows the 30-word default (never capped at 20 by
  the optional modules) with 24–72 pt type, and still fits one 1080×1920 sheet
  with every module on (`index.js`, `lib/wordcloud.js`, `web/lib/layout.js`).
- **Time-shaped numbers use the real listen dates.** Providers sent epoch
  **seconds** while the aggregators read milliseconds, so "busiest day" landed in
  January 1970, the hour and weekday strips collapsed into one bucket, the
  streak never rose above one day, the yearly wrapped counted zero plays and
  the `/stats` charts were empty. `createListen()` now stores milliseconds
  (`toListenMs`) and `lib/rhythm.js`, `lib/wrapped.js` and `web/lib/stats.js`
  normalise on read, so an older cached `report.json` is fixed too
  (`lib/listens.js`).
- **The landing showcase shows artwork that matches its labels.** The showcase
  used to reuse whatever portraits the last real report left in
  `generated/assets/`, so mosaic tiles and top-artist/album/track thumbnails
  showed real artists and covers next to invented names (and could repeat a
  tile). `scripts/showcase/artwork.mjs` now generates one deterministic abstract
  SVG per fictional artist, album and track from the name hash: every tile is
  unique, each picture belongs to its label, the committed WebPs are rebuilt and
  the workflow no longer needs a prior real render
  (`web/public/showcase/README.md`).
- **The landing gallery keeps its cards in line.** The three "Same month, your
  look" images now share the 9:16 source aspect ratio instead of flexing with
  their caption, so a caption that wraps can no longer shift one image above the
  others; the serif label is shorter so the three titles fit one line at every
  breakpoint.
- **The yearly wrapped page follows its URL.** `/wrapped` now opens on the
  current year instead of the previous one, the back link returns to the website
  with the monthly generator offered next to it, and a successful render of any
  year writes `?year=<year>` before refreshing, so the slide grid and download
  links appear instead of "No <year> deck in this browser yet". The year
  resolution lives in `web/lib/wrapped.js` with unit tests.
- **Custom date ranges are parsed in local time.** `REPORT_DATE_FROM` /
  `REPORT_DATE_TO` (the month tiles, multi-tile ranges and the Advanced inputs in
  the web UI, plus the CLI) used to be parsed as UTC, so east of UTC the window
  and the printed label drifted into the following month (`01 Oct - 01 Nov` for
  October) and the first hours of the month were dropped. Both boundaries are now
  built with local midnight and an invalid override falls back to the previous
  full calendar month with a warning (`lib/date-range.js`).
- **Check & Generate** now renders on the first press. A request that the render
  queue answers with `superseded` (a newer request for the same run replaced the
  pending job) is treated as "another render is in flight" instead of success, so
  the preview no longer points at a missing PNG. The client now waits until the
  PNG actually loads before showing *Done!*, keeps the previous preview visible
  while a render runs, retries the image while a superseded render finishes, and
  offers a **Retry** action when a render fails. The debounced auto-generate no
  longer races an explicit Check & Generate, and the `/api/generate` cache-vs-force
  decision moved into the tested `web/lib/generate.js` helper.
- The **Share** action uses the PNG prefetched after a render, so
  `navigator.share()` runs before the first `await` and iOS Safari keeps the
  click gesture that opens the share sheet; the image is no longer refetched on
  click. When the prefetch has not finished the handler still fetches the PNG,
  then shares it.
- The **📸 Instagram Story** action sends the PNG through the system share sheet
  instead of opening `instagram-stories://`, which cannot carry an image from a
  web page, so the app opened without it. Where file sharing is unavailable the
  PNG is downloaded with the *Add to story* instruction.
- The word cloud no longer shows "No tags found": an artist without a MusicBrainz
  id is resolved by name (search results include tags), a `429`/`5xx` from
  MusicBrainz puts it on cooldown for the rest of the render instead of retrying
  every artist, Deezer genres fill in when MusicBrainz has nothing, and the
  section is hidden when no tag data exists at all. Resolved ids and tags are
  cached under `REPORT_CACHE_DIR`.
- The word cloud now shows genre-level words with real size differences:
  MusicBrainz user tags are filtered to genres (no "british", "uk", "seen live"),
  Apple's `primaryGenreName` supplies a genre for the artists MusicBrainz does not
  cover, names are canonicalised so `Hip-Hop/Rap` and `hip hop` merge, and every
  genre is weighted by the playcount of the artists it describes.
- The cloud draws from the top 24 artists instead of 10 (the mosaic still uses at
  most 10), so a month produces up to 20 distinct words with several size tiers.
  MusicBrainz tags are resolved four artists per request and filtered against a
  committed snapshot of the genre vocabulary; free-form tags ("warp", "japan",
  "the lost generation") are dropped.
- An artist arriving both with and without a MusicBrainz id is now counted once
  in the mosaic, the top items and the word cloud.

### Security

- The public API is now bounded by environment variables instead of trusting every
  caller. A per-client token bucket (`web/lib/rate-limit.js`) limits
  `/api/generate`, `/api/validate`, `/api/fonts` and `/api/fetch-fonts` and answers
  `429` with `Retry-After`; JSON bodies are capped at `MAX_JSON_BYTES` (8 KB) and
  every field is length-bounded, so oversized or malformed payloads answer `400`
  naming the limit. `POST /api/fetch-fonts` is disabled unless
  `ALLOW_FONT_DOWNLOAD=true`, runs one download at a time and kills it on timeout;
  `/api/fonts?refresh=1` needs `ALLOW_FONT_REFRESH=true` and no longer blocks the
  event loop (`execFile` with a timeout instead of `execSync`). A hard
  `REPORT_MAX_RUNS` / `REPORT_MAX_DISK_MB` budget evicts the oldest runs before a
  render and answers `503` when the caller's own output cannot fit.
- `/api/health` reports the number of runs, bytes on disk, free space and the
  active limits, so an uptime monitor can alert before the host fills up.
- Public instances no longer fall back to the server `.env` credentials:
  `/api/validate` and `/api/generate` require the visitor's own username and API
  key, so an anonymous request can neither validate nor render the owner's
  account (which previously exposed the owner's name, scrobbles and preview).
- Every web render is written to `generated/runs/<runId>/`, with the run id kept
  in an `httpOnly` cookie (`sr_run`). `/api/report-image`, `/api/report-images`
  and `/api/report-assets` return 404 without that cookie, so one visitor can
  never fetch another visitor's preview. Cached `report.json` is reused only for
  the same username.
- The generator no longer runs on page load: it waits until the credentials have
  been verified in the current session, so a fresh visitor no longer sees the
  last rendered report.
- The API key is no longer remembered by default; `localStorage` persistence is
  opt-in under a new key (`storyreport.lastfm-creds.v2`) and the legacy entry is
  removed on load.
- `main` is protected: pull requests and passing checks are required, force
  pushes are disabled and history is linear.
- Secrets are kept out of the repository; CI fails on detected credentials.

## [1.0.0] - 2024-01-01

### Added

- Monthly Last.fm report rendered to a 1080×1920 PNG with Typst.
- Next.js web UI with live preview, module toggles, custom date ranges, two font
  selectors, background/accent colors and color presets extracted from artwork.
- Bundled Google Fonts and Font Awesome fonts downloaded with `npm run fonts`.
- Docker image containing Node.js, Typst and the font catalogue.
