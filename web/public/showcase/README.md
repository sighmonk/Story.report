# Landing showcase assets

The hero, crop and gallery files are **real renders of the real report template**,
produced from a real month of listening (November 2026) with the username replaced
by the neutral alias `mixtape.fm`. Nobody's username is shipped here.

The `demo-*` files are a separate, fully **synthetic** fixture for the interactive
artwork demo: three fictional months of the same fictional `mixtape.fm` listener,
with generated abstract artwork (`scripts/showcase/artwork.mjs`). No real account,
artist or artwork appears in them.

Only the `.webp` files are committed. The reports that produced them — listens,
downloaded artwork and `report.json` — live in `scripts/showcase/.real/` and
`scripts/showcase/.out/`, both git-ignored.

| File | Size | Used for |
| --- | --- | --- |
| `hero-report@1x.webp` | 540×960 | Hero phone frame (1×) and the gallery "Default" card |
| `hero-report@2x.webp` | 810×1440 | Hero phone frame (2×, `srcset`) |
| `stats-crop.webp` | 720×252 | "Numbers at a glance" panel |
| `mosaic-crop.webp` | 720×356 | "Top artists mosaic" panel |
| `tag-cloud-crop.webp` | 720×194 | "Tag cloud" panel |
| `variant-serif.webp` | 405×720 | Gallery: Playfair Display + Lora, amber accent |
| `variant-mono.webp` | 405×720 | Gallery: JetBrains Mono, mint accent |
| `demo-<look>-<accent>.webp` | 360×640 | Interactive demo: 3 looks × 3 accent variants |
| `demo-<look>-<accent>-swatch.webp` | 96×96 | Interactive demo: artwork swatch for each accent |

Total weight: ~320 KB for the hero/crops/gallery plus ~134 KB for the nine demo
renders and nine swatches. The demo images are below the fold and `loading="lazy"`,
so the initial page stays inside the 400 KB mobile / 700 KB desktop budget.

## Interactive artwork demo

`web/lib/showcase-demo.js` is the single source of truth for the three demo
looks (month, mosaic size, fonts, background, three accents and album names).
`scripts/showcase/build.mjs` imports it and renders exactly those combinations
into `scripts/showcase/.out/demo/<look>/<variant>/`; `web/components/ArtworkDemo.jsx`
reads the same manifest, so the page can never point at a missing file. Changing
a swatch only cross-fades pre-rendered images — no canvas, no client-side
rendering.

## Refreshing them from real data

1. Render a full month of the real account into the git-ignored directory (the
   default range is the previous complete month):

   ```bash
   REPORT_OUTPUT_DIR=scripts/showcase/.real \
   REPORT_SOURCE=listenbrainz \
   REPORT_USERNAME=luznygosc \
   REPORT_DISPLAY_NAME=mixtape.fm \
   npm start -- --force
   ```

   On PowerShell set the same names with `$env:… = "…"` first. `REPORT_DATE_FROM`
   and `REPORT_DATE_TO` pin a different month.

2. Build the showcase from that report:

   ```bash
   node scripts/showcase/build.mjs --from .real --assets
   ```

   The script copies `report.json` and `assets/` into the git-ignored
   `scripts/showcase/.out/`, rewrites `userInfo.username` to `mixtape.fm`, renders
   the default look plus the serif and mono variants with
   `REPORT_DISPLAY_NAME=mixtape.fm`, and crops/scales them with `ffmpeg` into this
   directory. `--assets` also renders the nine synthetic demo looks from
   `web/lib/showcase-demo.js`. `typst` and `ffmpeg` must be on `PATH`.

3. Update the alt text in `web/app/page.jsx` if the numbers or the top items
   changed: the page describes the real scrobbles, listening time, artist and
   album counts, and the tags that appear in the crops.

4. Commit only the regenerated `.webp` files.

## Privacy checklist

- [ ] `web/public/showcase/` contains `.webp` files only.
- [ ] No real username in the page source, the alt text, this README or the image
      metadata (`ffmpeg` writes no EXIF by default; check with
      `exiftool file.webp` if unsure).
- [ ] `scripts/showcase/.real/` and `scripts/showcase/.out/` are untracked
      (`git status` stays clean after a render).
- [ ] The alias is `mixtape.fm` in every crop and in the page copy.

## Synthetic fallback

`node scripts/showcase/build.mjs` without `--from` still renders a completely
fictional month (invented artists, albums and tracks, one generated abstract SVG
per entity from `scripts/showcase/artwork.mjs`). It needs no network and no real
report, so the showcase can always be rebuilt from a clean checkout — but the
committed pictures come from the real-data run above.

Check the crop offsets in `scripts/showcase/build.mjs` if the template layout
changed: the report is 2160×3840 px, so the `crop=W:H:X:Y` values are in that
space.
