# Development

## Requirements

- Node.js 20 or newer (see `.nvmrc`)
- [Typst](https://typst.app/) CLI available on `PATH`
- A ListenBrainz username for real runs (no API key needed). The legacy Last.fm
  source needs a Last.fm Pro API key

## Repository layout

```text
.
├── index.js              # generator entrypoint (fetch → aggregate → Typst → PNG)
├── config.js             # default layout, colors and typography
├── example.js            # offline sample render (no Last.fm credentials needed)
├── lib/
│   ├── aggregate.js      # provider-agnostic aggregation of a normalised listen list
│   ├── listens.js        # normalised listen model (artist/album/track keys)
│   └── sources/          # source adapters (`http.js`, `listenbrainz.js`, `lastfm.js`, registry)
├── scripts/
│   ├── fetch-fonts.js    # downloads the bundled font catalogue into fonts/
│   └── export-landing.js # extracts the prerendered landing page for Cloudflare Pages
├── web-landing/dist/     # generated static landing bundle (git-ignored)
├── web/                  # Next.js app (App Router only)
│   ├── app/              # pages (/, /app), favicon (icon.svg) and route handlers under api/
│   ├── components/       # Generator UI (client component)
│   ├── lib/
│   │   ├── palette.js    # median-cut palette extraction for color presets
│   │   ├── render-queue.js # FIFO render queue (concurrency, timeout)
│   │   ├── retention.js  # sweeps expired generated/runs/<runId>/ dirs
│   │   ├── runs.js       # sr_run cookie <-> generated/runs/<runId>/
│   │   ├── storage.js    # resolves run artefacts by run id (local driver)
│   │   └── share.js      # share-link helpers (X intent, Instagram deep link)
│   └── public/
│       └── brand/        # hand-written logo SVGs: mark, mono mark, wordmark
├── docs/                 # documentation (this folder)
├── deploy/               # docker-compose example for self-hosting
└── generated/            # runtime output (git-ignored)
```

## Brand assets

The logo is hand-written SVG — no embedded raster, no font references and no
`<text>`: the letterforms are paths, so the name is not selectable text.

| File | Used by |
| --- | --- |
| `web/public/brand/mark.svg` | `README.md`, `docs/README.md` and anywhere a square app mark is needed. Dark plate with a cream "s.r" monogram, a softer "r" shoulder and a cyan record (filled centre plus a thin ring) instead of a plain dot, so it reads on `#0f0f0f` and on `#f4f1ea`. |
| `web/public/brand/mark-mono.svg` | One-colour variant drawn with `currentColor`. No plate, so it inherits the surrounding text colour on light or dark backgrounds (inline it, or wrap it in an element with a colour, when `currentColor` must follow the UI). |
| `web/public/brand/wordmark.svg` | Lock-up (mark + outlined "Story.report") used by the landing nav, the landing footer and the generator header. The "o" of "Story" is drawn as a vinyl record (two rings and a cyan centre hole) for the music cue, at the same outer diameter as the other lowercase letters. Cream on purpose: it is only used on the dark UI. |
| `web/app/icon.svg` | App Router favicon convention — Next.js serves it as `/icon.svg`, no `<link rel="icon">` needed. |

`npm run landing:export` copies `web/public` into `web-landing/dist`, so the
`brand/` files ship with the static landing bundle.

### Social preview assets

`npm run social` (`scripts/build-social-assets.mjs`) renders three committed
PNGs from the vectors and the showcase render:

| File | Size | Used by |
| --- | --- | --- |
| `web/public/opengraph-image.png` | 1200×630 | `openGraph.images` and `twitter.images` in `web/app/layout.jsx` |
| `web/public/icon-512.png` | 512×512 | `<link rel="icon">` PNG fallback for browsers without SVG support |
| `web/public/apple-icon.png` | 180×180 | `apple-touch-icon` |

The card is composed in Typst (`scripts/social/card.typ`) with the binary the
report already needs, and the rasterised PNG is re-compressed losslessly with
`ffmpeg -compression_level 9` (the photographic showcase crop otherwise leaves it
~25 % over the crawler budget). The script verifies the PNG dimensions, fails
when the card grows past 300 KB (WhatsApp and some crawlers drop heavy previews)
and points at `npm run social` when an asset is missing. Re-run it after a brand
or showcase change and commit the output.

## First run

```bash
npm install
npm --prefix web install
cp .env.example .env    # then set LISTENBRAINZ_USERNAME
npm start               # writes generated/report.png
npm run web             # web UI on http://localhost:3000
```

Use `npm run example` to render a report from bundled sample data — it needs
Typst but no API credentials.

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Generate the report for the previous full month |
| `npm run start:force` | Ignore the cached `generated/report.json` and refetch |
| `npm run web` | Start the Next.js UI (landing at `/`, generator at `/app`) |
| `npm test` | Run the `node:test` unit tests for the generator helpers and `web/lib` |
| `npm --prefix web test` | Run the `node:test` unit tests for `web/lib` helpers |
| `npm run fonts` | Download the bundled font catalogue (`-- --force` to refresh) |
| `npm run landing:export` | Build the static landing bundle in `web-landing/dist` (Cloudflare Pages) |
| `npm run example` | Render a sample report from local data |

## Environment variables

Required for real reports:

| Variable | Description |
| --- | --- |
| `REPORT_SOURCE` | `listenbrainz` (default) or `lastfm` |
| `LISTENBRAINZ_USERNAME` | ListenBrainz username used when the source is `listenbrainz` |
| `LASTFM_API_KEY` / `LASTFM_USERNAME` | Legacy source only; the key requires Last.fm Pro |

Optional overrides (the web UI sets them per run):

| Variable | Description |
| --- | --- |
| `REPORT_DATE_FROM` / `REPORT_DATE_TO` | Custom range, ISO `YYYY-MM-DD`, interpreted in local time |
| `REPORT_FONT` / `REPORT_FONT_SECONDARY` | Primary / secondary font family |
| `REPORT_BG` / `REPORT_ACCENT` | Background / accent color (hex); defaults `#0f0f0f` / `#00d9ff` |
| `REPORT_TEXT_COLOR_MODE` | `auto`, `light` or `dark` |
| `REPORT_TIME_UNITS` | `auto` (default), `hours` or `minutes` |
| `REPORT_FOOTER_TEXT` | Footer text (empty hides the footer) |
| `REPORT_DISPLAY_NAME` | Label in the report header instead of the Last.fm username |
| `REPORT_MOSAIC_ARTIST_COUNT` | Artists in the mosaic (2–10) |
| `REPORT_WORDCLOUD_TAG_COUNT` | Words drawn in the tag cloud (1–30, default 30) |
| `REPORT_WORDCLOUD_INCLUDE_TAGS` | Include the provider's non-genre tags in the cloud (on by default; set `false` for genres only) |
| `REPORT_ENABLE_MOSAIC` / `REPORT_ENABLE_STATISTICS` / `REPORT_ENABLE_TOP_ITEMS` / `REPORT_ENABLE_WORDCLOUD` | Module toggles (`false` disables) |
| `REPORT_ENABLE_BUSIEST_DAY` / `REPORT_ENABLE_RHYTHM` / `REPORT_ENABLE_WEEKDAY` / `REPORT_ENABLE_STREAK` / `REPORT_ENABLE_GENRE_BARS` / `REPORT_ENABLE_CONCENTRATION` | Optional insight modules (`true` enables; off by default) |
| `REPORT_LASTFM_USERNAME` / `REPORT_LASTFM_API_KEY` | Per-run credentials (deprecated: use `REPORT_USERNAME` / `REPORT_API_KEY`) |
| `REPORT_USERNAME` / `REPORT_API_KEY` | Per-run credentials; the web UI sets them from the form |
| `REPORT_FONTS_DIR` | Bundled fonts directory passed to Typst (default `fonts/`) |
| `REPORT_CACHE_DIR` | Cache for public metadata (Deezer artist pictures, MusicBrainz tags; default `.cache/`) |

Web build-time variables (only for the landing page split):

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Absolute URL of the generator when the landing page is hosted separately; unset links to `/app` on the same origin |
| `NEXT_PUBLIC_SITE_URL` | Public origin of the landing page; makes the canonical and `og:url` absolute per route (falls back to `https://storyreport.sighmonk.com` when unset) |

## Conventions

- Code, comments, documentation and commit messages are written in English.
- Keep the 1080×1920 output size; layout changes belong in `generateTypstTemplate`.
- Keep `npm start` working as the primary CLI command.
- Never commit `.env`, `generated/` or `fonts/`.
- Update the relevant page in `docs/` whenever behaviour changes.
- Split a change into several focused commits (data and logic, UI, tests, docs)
  instead of one large commit; the pull request still squash-merges into `main`.
  Commits are authored by the repository owner, without a Copilot co-author.

## Verification before opening a pull request

```bash
node --check index.js
npm test                 # node:test unit tests for lib/ and web/lib helpers
npm --prefix web run build
npm --prefix web test    # node:test unit tests for web/lib helpers
npm run example          # renders generated/report.png without credentials
```

CI runs the same checks plus a secret scan; see [CI/CD](./deployment.md#cicd).
