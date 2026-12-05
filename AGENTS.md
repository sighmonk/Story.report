# AGENTS.md

## Purpose

This repository generates a monthly Last.fm Instagram Story report.

Primary runtime entrypoint:
- index.js

**Primary web interface (all routes use the App Router):**
- web/app/page.jsx (landing page)
- web/app/layout.jsx (metadataBase, canonical/og:url, Open Graph card)
- web/app/app/page.jsx (generator route with page metadata)
- web/app/stats/page.jsx (statistics module: cached report or a fetched period)
- web/components/StatsPeriodPicker.jsx (month tiles, whole-year select and custom range for /stats)
- web/lib/stats-period.js (validated ?from&to resolution; cached-vs-fetch decision)
- web/app/privacy/page.jsx (privacy note: no accounts, no analytics, retention)
- web/app/terms/page.jsx (fair-use terms and the not-affiliated disclaimer)
- web/app/wrapped/page.jsx (yearly wrapped deck: year picker, slide preview, PDF/PNG export)
- web/app/api/wrapped/route.js (renders the deck through the render queue)
- web/app/api/wrapped-file/route.js (cookie-scoped slide PNGs and the PDF)
- web/app/api/stats/route.js (fetches and aggregates a month/year/custom range)
- web/app/api/stats-export/route.js (CSV tables and SVG charts from the run cache)
- web/components/Wrapped.jsx (client year picker, generate form and slide grid)
- web/components/SlideGallery.jsx (full-size slide viewer: prev/next, keyboard
  arrows, download and Escape/backdrop close)
- web/components/ArtworkDemo.jsx (landing artwork-colour demo with cross-fading WebP looks)
- web/components/StatsAccountForm.jsx (account form + Fetch this period on /stats)
- web/components/StatsExport.jsx (CSV/SVG/PNG downloads and copy-link on /stats)
- web/components/SpotifyImport.jsx (file picker shared by /app, /stats and
  /wrapped: reads the export in the browser and uploads the compact history)
- web/components/SiteFooter.jsx (shared footer linking privacy, terms, GitHub and docs)
- web/app/robots.js (crawl rules and the sitemap URL; /api/ is disallowed)
- web/app/sitemap.js (the six public routes)
- web/app/api/health/route.js (health probe)
- web/app/api/report-image/route.js (preview PNG, scoped to the caller's run cookie;
  `?page=N` serves one page of a multi-page report and `X-Report-Pages` carries the count)
- web/app/api/generate/route.js (spawns index.js through the render queue)
- web/app/api/validate/route.js (validates the selected source's account)
- web/app/api/fonts/route.js (lists fonts Typst can render)
- web/app/api/fetch-fonts/route.js (triggers the bundled font download)
- web/app/api/report-assets/route.js (serves generated/assets/ to the UI)
- web/app/api/report-images/route.js (lists top artist/album/track image files)
- web/app/api/spotify-import/route.js (stores one compact Spotify export per run;
  the browser unpacks the ZIP, so no archive reaches the server)
- web/components/Generator.jsx (client component, `'use client'`)
- web/components/ColorField.jsx (background/accent swatch + `react-colorful` popover picker)
- web/components/ChartZoom.jsx (per-card expand dialog for the `/stats` charts)
- web/components/RenderProgress.jsx (render stage panel: elapsed time, hints, retry)
- web/components/icons.jsx (inline SVG icon set; inherits `currentColor`, sized in `em`)
- web/lib/runs.js (per-browser run id; maps it to `generated/runs/<runId>`)
- web/lib/rate-limit.js (per-client token bucket for the public API routes)
- web/lib/limits.js (JSON body cap and field-length validation)
- web/lib/http-json.js (reads a response as JSON; readable error for an HTML body)
- web/lib/site-url.js (public origin for canonical and Open Graph URLs; defaults to
  the deployed site)
- web/lib/route-error.js (turns an unexpected route exception into a JSON 500)
- web/lib/fonts-cache.js (shared cache of the fonts Typst can render)
- web/lib/disk-budget.js (REPORT_MAX_RUNS / REPORT_MAX_DISK_MB eviction before a render)
- web/lib/usage-cache.js (15 s cache of the /api/health storage walk)
- web/lib/turnstile.js (optional human verification; skipped without a secret)
- web/lib/log.js (structured render logs without credentials)
- web/lib/metrics.js (in-memory render metrics exposed by /api/health)
- lib/wrapped.js (yearly wrapped aggregates: year range, monthly trend, per-day
  series, busiest day/month, streak, weekday/hour peaks and strips, listening
  time, concentration)
- lib/wrapped-template.js (pure yearly deck builder; `WRAPPED_SLIDE_COUNT`)
- lib/wrapped-template.test.js (node:test coverage for the deck template)
- lib/monthly-template.js (monthly story body and artist mosaic shared by the
  monthly report and the yearly deck's monthly-style slide)
- lib/monthly-template.test.js (node:test coverage for the shared monthly body)
- lib/typst-text.js (shared Typst markup escaping)
- lib/discovery.js (pure discovery selection plus the optional adapter calls for
  the `/stats` card and the wrapped slide)
- lib/discovery.test.js (node:test coverage for the discovery rules)
- lib/artist-similarity.js (pure artist map for `/stats`: genre vectors, cosine
  similarity, deterministic MDS layout, clusters and listening coherence)
- lib/artist-similarity.test.js (node:test coverage for the artist map)
- lib/wrapped.test.js (node:test coverage for the wrapped aggregates)
- web/lib/render-queue.js (FIFO render queue: concurrency cap, timeout, queue stats)
- web/lib/retention.js (deletes expired `generated/runs/<runId>/` directories)
- web/lib/storage.js (resolves run artefacts by run id; version-guards the
  per-run stats cache; `local` driver only)
- web/lib/storage.test.js (node:test coverage for the stats version guard)
- web/lib/render-queue.test.js, web/lib/retention.test.js (queue and retention unit tests)
- web/lib/share.js (share text, X intent, download filenames)
- web/lib/report-pages.js (pure page arithmetic and page-aware preview URLs for a
  multi-page report; `web/lib/report-pages.test.js` covers it)
- web/lib/share.test.js (unit tests run by `npm --prefix web test`)
- web/lib/generate.js (cache-vs-force decision for `/api/generate`)
- web/lib/generate-response.js (`/api/generate` response interpretation)
- web/lib/generator-form.js (Enter-to-check predicate for the account fields)
- web/lib/layout.js (validated `sr_layout_v1` persistence of the last look)
- web/lib/account.js (validated `sr_account_v1`: remembered source and per-source
  username shared by the generator, stats and wrapped; never the API key)
- web/lib/months.js (month tiles, whole-month ranges, selection rules)
- web/lib/render-phase.js (render phase machine, elapsed formatting, queue hints)
- web/lib/report-image.js (resolves only when the rendered PNG actually loads)
- web/lib/palette.js (median-cut color extraction used by image color presets)
- web/lib/stats.js (pure statistics view model for /stats; no I/O)
- web/lib/music-links.js (pure Deezer / MusicBrainz / Last.fm link builder for /stats rows)
- web/lib/stats-cache.js (global `generated/stats/` cache: key, TTL, sweep)
- web/lib/stats-fetch.js (bounded range rules, previous range, error messages)
- web/lib/stats-export.js (pure CSV tables and SVG charts)
- web/lib/sources.js (the data-source list shared by every page and route)
- web/lib/spotify-export.js (browser side of the export import: ZIP unpacking,
  30-second filter, compact payload and gzip upload)
- web/lib/spotify-export.test.js (unit tests run by `npm --prefix web test`)
- web/lib/showcase-demo.js (shared manifest for the landing artwork demo: three
  real months and the album-cover palettes their swatches use)
- web/lib/stats.test.js (unit tests run by `npm --prefix web test`)
- web/lib/gallery.js (wrap-around index arithmetic for the wrapped slide viewer)
- web/lib/gallery.test.js (unit tests run by `npm --prefix web test`)
- web/public/brand/ (hand-written logo SVGs: mark.svg, mark-mono.svg, wordmark.svg)
- web/public/opengraph-image.png (1200x630 social card; regenerate with `npm run social`)
- web/public/icon-512.png, web/public/apple-icon.png (PNG icons for the same assets)
- scripts/social/card.typ, scripts/social/icon.typ (Typst sources for those PNGs)
- scripts/build-social-assets.mjs (renders and validates the social assets)
- web/public/showcase/ (real report renders and crops used by the landing page; see its README)
- scripts/showcase/build.mjs (renders the real showcase months, the demo looks
  and the crops; skips the demo without real fixtures)
- scripts/showcase/report-albums.mjs (finds an album's artwork in a cached
  `report.json`)
- web/app/icon.svg (App Router favicon; same mark as brand/mark.svg)

Primary output:
- generated/report.png (CLI)
- generated/runs/<runId>/report.png (web UI; run id is an httpOnly sr_run cookie)

Documentation lives in docs/ (getting-started, development, architecture,
deployment, cloudflare-tunnel, faq, roadmap).

## Invariants

1. Time window (default behavior)
- By default, uses the previous full calendar month.
- Start: day 01 00:00:00 (local time).
- End: last day of that month 23:59:59 (local time).
- Can be overridden via REPORT_DATE_FROM and REPORT_DATE_TO environment variables (ISO format: YYYY-MM-DD).

2. Data consistency
- Core metrics must come from the same listen dataset returned by the configured
  source adapter (`REPORT_SOURCE`, see lib/sources) for the same `[from, to]` window.
- Do not mix all-time data with monthly report metrics.

3. Output structure
- Keep runtime artifacts under generated/.
- Keep downloaded images under generated/assets/ (web: generated/runs/<runId>/assets/).
- Keep Typst source under generated/report.typ.
- Keep final image under generated/report.png (page 1 of a multi-page report; the
  pages themselves are generated/report-<n>.png).
- Web renders never share a directory: /api/generate sets REPORT_OUTPUT_DIR to
  generated/runs/<runId>/ and every other route resolves the same run id from
  the sr_run cookie.
- Run artefacts are resolved through web/lib/storage.js by run id only; read
  handlers must never build a generated/ path themselves.
- Web run directories older than REPORT_RUN_TTL_HOURS are swept; the caller's
  current run directory is never deleted.
- Compile without `--pages 1`: a monthly report writes one `report-<n>.png` per
  page and copies page 1 to `report.png`. Nothing is shrunk to stay on one page;
  content that does not fit flows to the next 1080x1920 page.

4. Module system
- All report modules (statistics, mosaic, top items, word cloud) can be toggled via environment variables.
- Default: all modules enabled.
- REPORT_ENABLE_MOSAIC, REPORT_ENABLE_STATISTICS, REPORT_ENABLE_TOP_ITEMS, REPORT_ENABLE_WORDCLOUD.
- Optional insight modules, off by default: REPORT_ENABLE_BUSIEST_DAY,
  REPORT_ENABLE_RHYTHM, REPORT_ENABLE_WEEKDAY, REPORT_ENABLE_STREAK,
  REPORT_ENABLE_GENRE_BARS (replaces the cloud), REPORT_ENABLE_CONCENTRATION.

5. Image policy
- Prefer the artwork carried by the listens themselves, then provider metadata.
- Fallback order for track image:
  1) artwork of the top track's listens (Cover Art Archive release / Last.fm track image)
  2) top-track album image
  3) top-track artist image
  4) top-artist image

6. Git hygiene
- Never commit secrets (.env).
- Never commit runtime artifacts from generated/.
- All code, comments, documentation, commit messages, issue and pull request
  text are written in English.
- Every change goes through: issue -> branch -> implementation -> pull request ->
  squash merge into main. Never push directly to main.
- Commits are authored by the repository owner. Do not add Copilot as a
  co-author and never request a Copilot code review on a pull request. An AI
  assistant commits with the owner's identity and never adds a Co-authored-by
  trailer.
- Split the work into several focused commits instead of one large commit: a fix
  and its test stay together, data and logic changes stay apart from UI changes,
  and documentation gets its own commit. Do not fold everything into a single
  commit before opening the pull request; the pull request still squash-merges
  into main.
- utils.js is currently unused helper file (can be removed or enhanced for future features).

## Development workflow

1. Install dependencies
- npm install
- cd web && npm install

2. Run generator
- npm start (add --force via `npm run start:force` to ignore the cached report.json)

3. Run web UI
- npm run web

4. Validate after code edits
- node --check on every touched .js file
- npm test
- npm --prefix web run build
- npm --prefix web test (node:test unit tests for web/lib helpers)
- npm run example (renders generated/report.png from bundled sample data)
- Ensure generated/report.png is created.
- npm run wrapped:fixture (renders the yearly deck from synthetic data and fails on a page spill)
- Confirm date range in output matches previous full month.

5. CI/CD
- .github/workflows/ci.yml runs the checks above plus a dependency audit and a secret scan on every pull request.
- .github/workflows/pages.yml builds `web-landing/dist` and deploys the landing page to Cloudflare Pages; it is skipped with a notice when the Cloudflare secrets are missing.
- .github/workflows/cd.yml builds ghcr.io/sighmonk/story.report and deploys to the server on every push to main.
- main is protected: pull requests and passing `Build & test` and `Secret scan` checks are required.

## Editing guidance

When changing functionality:
- Update README.md and the matching page under docs/ if behavior changed
  (getting-started, development, architecture, deployment, faq, roadmap).
- Keep functions small and deterministic.
- Preserve backward-compatible CLI behavior: npm start should remain the primary command.

When changing visual layout:
- Edit generateTypstTemplate in index.js.
- Keep 1080x1920 output size.
- The monthly body may run to more than one page: it flows rather than shrinking,
  so the mosaic keeps the count the visitor picked and the top-item artwork keeps
  its 144 pt width whatever modules are on. Wrap a module (label and chart) in
  `#block(breakable: false)` so a page break cannot orphan its label, and keep the
  date, the name and `Generated by Story.report` in the Typst page furniture.
- The yearly deck also has one fixed page per slide: pass long labels through
  `truncateDeckLabel`, keep the monthly-style cloud at a fixed height, and keep
  `npm run wrapped:fixture` (long names, 30 tags) at 12 pages.
- Avoid introducing unsupported fonts by default on Windows.

When changing the web UI:
- Edit files under web/app (routes) and web/components (UI).
- Keep the brand SVGs hand-written (paths only, no `<text>`, no `<image>`, no
  font references) and reuse web/public/brand/wordmark.svg for the logo lock-up
  instead of re-drawing it in JSX or CSS.
- Keep the preview endpoint serving the caller's generated/runs/<runId>/report.png with no-store caching, and keep returning 404 when the run cookie is missing.
- Keep new routes and API handlers in the App Router (web/app); do not add a pages/ directory.

## API notes

Provider calls live behind the adapters in `lib/sources/`.

ListenBrainz (`lib/sources/listenbrainz.js`, default) — no key required:

- `GET /1/user/{user}/listens` (1000 per page, paged backwards on `max_ts`; `min_ts` cannot be combined with it)
- `GET /1/user/{user}/listen-count`
- MusicBrainz `GET /ws/2/artist?query=artist:"A" OR artist:"B"` resolves and tags
  up to four artists per request (search results carry `tags`). Only tags that
  appear in the committed genre vocabulary (`lib/sources/musicbrainz-genres.json`)
  are used. 1 req/s, cached; repeated `429`/`5xx` puts the endpoint on cooldown
- MusicBrainz `GET /ws/2/release/{mbid}?inc=tags` and
  `GET /ws/2/recording/{mbid}?inc=tags` for the album genres and track tags of the
  top five releases/recordings of a range (`/stats` only). Entities without an
  MBID are skipped, answers are cached for 30 days in
  `.cache/musicbrainz-{album,track}-tags.json`, and a failed lookup drops that
  entity instead of the ranking
- Apple `GET /search?term=NAME&entity=musicArtist` for `primaryGenreName`, the
  broad genre that covers artists MusicBrainz has no data for (top 10 artists,
  cached)
- Deezer `GET /search/artist`, `GET /genre` and `GET /artist/{id}/albums` for
  pictures, discovery albums and for the genre fallback when the other two have
  nothing
- Cover Art Archive `GET /release/{mbid}/front-250` for album artwork
- Discovery suggestions (`/stats` and the wrapped slide), all public, no token,
  cached and capped to one short attempt: Labs
  `POST /similar-artists/json` (batched, up to five seed MBIDs),
  `GET /1/cf/recommendation/user/{user}/recording` (204 means an empty slot),
  `GET /1/lb-radio/artist/{mbid}?pop_begin=0&pop_end=100` (fallback), and
  `GET /1/metadata/recording/?recording_mbids=…` for titles and cover art

Last.fm (`lib/sources/lastfm.js`, legacy) — every method below needs a Pro-backed key:

- user.getInfo
- user.getRecentTracks
- artist.getInfo
- album.getInfo
- track.getInfo
- artist.getTopTags

Since 1 December 2026 every Last.fm read method requires an API key owned by a
Last.fm Pro subscriber and answers HTTP 403 with error code 33 otherwise.

Libre.fm (`lib/sources/librefm.js`) — the same AudioScrobbler 2.0 methods served
by `lib/sources/audioscrobbler.js` against `https://libre.fm/2.0`, with no key.
It returns no artwork, so the adapter falls back to Deezer's public search, and
its error body wraps the code (`{"error":{"#text":…,"code":"6"}}`), so the shared
parser normalises both shapes. A per-artist tag lookup fails soft.

Spotify export (`lib/sources/spotify-import.js`) — no network: it reads
`generated/runs/<runId>/listens/spotify.json.gz`, the compact history the browser
built from the visitor's *Extended streaming history* ZIP (`lib/spotify-history.js`
defines the tuples and the payload validation). Artwork comes from Deezer, tags
from MusicBrainz by artist name through `lib/sources/musicbrainz-tags.js`
(batches of four, 1 req/s, 30-day cache). The import route caps the compressed
upload with `IMPORT_MAX_BYTES` and the play count with `SPOTIFY_MAX_LISTENS`.

If adding methods, keep rate-limit-friendly usage and clear fallback handling.

## Environment Overrides (REPORT_OVERRIDES)

The web UI communicates with the generator through environment variables:

- REPORT_FONT - Font family selection (primary)
- REPORT_FONT_SECONDARY - Secondary font for labels/captions (falls back to the primary font when empty)
- REPORT_BG - Background color hex (default #0f0f0f)
- REPORT_ACCENT - Accent color hex (default #00d9ff; the yearly deck defaults to
  config.colors.wrappedAccent, #f2b544)
- REPORT_FOOTER_TEXT - Custom footer (empty = no footer)
- REPORT_DISPLAY_NAME - Label in the report header instead of the Last.fm username
- REPORT_DATE_FROM/REPORT_DATE_TO - Custom date range
- REPORT_MOSAIC_ARTIST_COUNT - Number of artists in mosaic (2-10)
- REPORT_WORDCLOUD_TAG_COUNT - Words drawn in the tag cloud (1-30, default 30)
- REPORT_WORDCLOUD_INCLUDE_TAGS - Include the provider's non-genre tags in the cloud (on by default; set `false` for genres only)
- REPORT_ENABLE_MOSAIC - Enable top artists mosaic
- REPORT_ENABLE_STATISTICS - Enable statistics module
- REPORT_ENABLE_TOP_ITEMS - Enable top items section
- REPORT_ENABLE_WORDCLOUD - Enable word cloud
- REPORT_ENABLE_BUSIEST_DAY - Busiest/quietest day cards (default off)
- REPORT_ENABLE_RHYTHM - Plays-by-hour strip (default off)
- REPORT_ENABLE_WEEKDAY - Plays-by-weekday strip (default off)
- REPORT_ENABLE_STREAK - Longest streak card (default off)
- REPORT_ENABLE_GENRE_BARS - Genre bars instead of the cloud (default off)
- REPORT_ENABLE_CONCENTRATION - Top-5 artist share (default off)
- REPORT_TEXT_COLOR_MODE - Text color strategy (auto/light/dark)
- REPORT_TIME_UNITS - Listening-time unit: auto (days + hours), hours, minutes
- REPORT_SOURCE - Source adapter: `listenbrainz` (default), `librefm`, `lastfm`
  or `spotify-import`
- LISTENBRAINZ_USERNAME - ListenBrainz username used by the CLI for the default source
- LIBREFM_USERNAME - Libre.fm username used by the CLI for `REPORT_SOURCE=librefm`
- REPORT_LISTENS_FILE - Compact history the import source reads (the web UI sets
  it to `generated/runs/<runId>/listens/spotify.json.gz`)
- IMPORT_MAX_BYTES - Largest compressed Spotify export accepted by
  `/api/spotify-import` (default 16 MB)
- REPORT_USERNAME - Per-run username override for the configured source
- REPORT_API_KEY - Per-run API key override (only sources that need a key)
- REPORT_LASTFM_USERNAME - Deprecated alias of REPORT_USERNAME
- REPORT_LASTFM_API_KEY - Deprecated alias of REPORT_API_KEY
- REPORT_CACHE_DIR - Cache for public metadata (Deezer pictures, MusicBrainz tags; default <repo>/.cache)
- REPORT_FONTS_DIR - Directory with bundled fonts passed to Typst via --font-path (default: <repo>/fonts)
- REPORT_OUTPUT_DIR - Output directory for one run (default: <repo>/generated); the web UI sets generated/runs/<runId>
- RENDER_MAX_CONCURRENCY - Renders allowed to run in parallel inside the web process (default 1)
- RENDER_MAX_QUEUE - Pending renders before /api/generate answers 429 with Retry-After (default 4)
- RENDER_TIMEOUT_MS - Hard limit per render; the index.js child process is killed when it elapses (default 120000)
- REPORT_RUN_TTL_HOURS - Age at which generated/runs/<runId>/ is swept (default 24, 0 disables)
- RATE_LIMIT_WINDOW_MS / RATE_LIMIT_MAX / RATE_LIMIT_<ROUTE>_MAX - token-bucket limits for
  /api/generate (30/min), /api/validate (60/min), /api/fonts (10/min), ?refresh=1 (3/min)
  and /api/fetch-fonts (3/min); 429 carries Retry-After
- MAX_JSON_BYTES - Largest accepted JSON request body (default 8192); bigger bodies answer 400
- STATS_TIMEOUT_MS - Wall-clock budget for one /api/stats fetch (default 60000); the listen
  pagination is aborted and the route answers 504 when it expires, 0 disables it
- REPORT_MAX_RUNS / REPORT_MAX_DISK_MB - Hard budget for generated/runs/; the oldest runs are
  evicted and a render that still does not fit answers 503 (default 200 runs / 2048 MB, 0 disables)
- ALLOW_FONT_DOWNLOAD / ALLOW_FONT_DOWNLOAD_FORCE / ALLOW_FONT_REFRESH - operator switches for
  the font endpoints; all default to off on a public instance
- FONT_DOWNLOAD_TIMEOUT_MS / FONT_LIST_TIMEOUT_MS - child-process limits for the font endpoints
- TURNSTILE_SECRET_KEY - runtime secret; when set, /api/generate requires a valid Turnstile token
- NEXT_PUBLIC_TURNSTILE_SITE_KEY - build-time site key that renders the Turnstile widget
- REPORT_PERIOD - set to `year` to render the yearly wrapped deck instead of the monthly story
- REPORT_YEAR - year for REPORT_PERIOD=year (default: the previous calendar year)
- NEXT_PUBLIC_APP_URL - Absolute URL of the generator when the landing page is hosted on Cloudflare Pages (unset links to /app)
- NEXT_PUBLIC_SITE_URL - Public origin of the landing page, used for canonical and og:url
  (falls back to https://storyreport.sighmonk.com, so a build without it can never
  advertise localhost)

All overrides are optional; defaults apply if not specified.

The web UI exposes a source selector (ListenBrainz, the default, Libre.fm, the
legacy Last.fm, and the Spotify export import), a username field and — only for
Last.fm — an API key field with a link
to https://www.last.fm/api/account/create. `web/app/api/validate/route.js` checks
the selected account before generation: `GET /1/user/{user}/listens?count=1`
plus `listen-count` for ListenBrainz, `user.getInfo` for Last.fm. A username is
always required, but the API never falls back to the instance `.env`
credentials — a public deployment must not hand the owner's data to visitors.

## Fonts

- The report uses two fonts: `primary` (base text) and `secondary` (labels,
  captions, footer). `secondary` defaults to `primary` (single-font report).
- `index.js` emits `#let font-secondary = ...` and applies it via `font: font-secondary`
  on the supporting text elements. Set it with `REPORT_FONT_SECONDARY` or
  `config.typography.fontSecondary`.
- Bundled fonts live in `fonts/` (git-ignored) and are downloaded by
  `scripts/fetch-fonts.js` (`npm run fonts`, add `-- --force` to re-download).
  This includes the Google Fonts catalogue **and** the Font Awesome Free desktop
  fonts required by the Typst `fontawesome` package (report icons).
- `index.js` passes the fonts directory to Typst with `--font-path`; the directory
  defaults to `<repo>/fonts` and can be changed with `REPORT_FONTS_DIR`.
- `web/app/api/fonts/route.js` lists renderable fonts (query `?refresh=1` bypasses the cache)
  and reports `canDownload`/`canRefresh` so the UI only offers the button where it works.
  The shared cache lives in `web/lib/fonts-cache.js`.
- `web/app/api/fetch-fonts/route.js` triggers the download and clears the font cache on
  success, so the web UI shows the new count without `ALLOW_FONT_REFRESH`.
- JSON API routes are wrapped with `jsonRoute()` from `web/lib/route-error.js`, and the
  client reads every response through `readJsonResponse()` (`web/lib/http-json.js`) so an
  HTML error page never surfaces as a `JSON.parse` exception.
- The font `<select>` previews bundled families in their own typeface via a
  Google Fonts CSS `<link>` (loaded on demand when the select is focused),
  separate from the server-side TTFs used by Typst.
- The Docker build downloads the fonts and bakes them into the runtime image.
