# Landing showcase assets

Every file here is a **real render of the real report template** from a real
month of listening, with the username replaced by the neutral alias
`mixtape.fm`. Nobody's username is shipped here.

- The hero, the crops and the gallery come from **November 2026**.
- The interactive demo (`demo-*`) comes from **three real months** —
  September, October and November 2026 — and its swatches are the covers of
  real albums from those months. The card fonts, the mosaic size and the
  palettes are the only synthetic part of the selection.

Only the `.webp` files are committed. The reports that produced them — listens,
downloaded artwork and `report.json` — live in the git-ignored
`scripts/showcase/.real/<YYYY-MM>/` and `scripts/showcase/.out/`.

| File | Size | Used for |
| --- | --- | --- |
| `hero-report@1x.webp` | 540×960 | Hero phone frame (1×) and the gallery "Default" card |
| `hero-report@2x.webp` | 810×1440 | Hero phone frame (2×, `srcset`) |
| `stats-crop.webp` | 720×252 | "Numbers at a glance" panel |
| `mosaic-crop.webp` | 720×374 | "Top artists mosaic" panel |
| `tag-cloud-crop.webp` | 720×194 | "Tag cloud" panel |
| `variant-serif.webp` | 405×720 | Gallery: Playfair Display + Lora, amber accent |
| `variant-mono.webp` | 405×720 | Gallery: JetBrains Mono, mint accent |
| `demo-<month>-<album>.webp` | 320×569 | Interactive demo: 3 months × 3 album palettes |
| `demo-<month>-<album>-swatch.webp` | 96×96 | Interactive demo: the album cover that palette came from |

Total weight: ~285 KB for the hero, the crops and the gallery, plus ~185 KB for
the nine demo renders and nine swatches. The hero only ships one of its two
sizes per viewport (55 KB at 1×, 95 KB at 2×) and the demo images are below the
fold and `loading="lazy"`, so the initial page stays inside the 400 KB mobile /
700 KB desktop budget.

## Interactive artwork demo

`web/lib/showcase-demo.js` is the single source of truth: three real months
(September, October and November 2026), one look each (fonts and mosaic size),
and three albums per month. The first album of a month is the one the report
itself shows — the month's most-played album — and the other two are albums from
the same month with clearly different palettes.

For every variant the background **and** the accent are the pair
`web/lib/palette.js` extracts from that album's cover (`medianCutQuantize` then
`extractBackgroundAndAccent`, sampled on a 96×96 centre crop — the same code the
generator's "use the artwork colours" preset runs). `scripts/showcase/build.mjs`
imports the manifest, resolves each cover (the month report's own `album.jpg`
for the top album, then the Cover Art Archive, then the same Deezer fallback the
generator uses), renders exactly those combinations into
`scripts/showcase/.out/demo/<month>/<album>/`, crops the swatch from the cover
and **fails when a computed palette no longer matches the hex values in the
manifest** — so the labels can never drift from the commits.
`web/components/ArtworkDemo.jsx` reads the same manifest, so the page can never
point at a missing file. Changing a swatch only cross-fades pre-rendered images —
no canvas, no client-side rendering.

Downloaded covers are cached in `.cache/showcase-covers/` (git-ignored), so
repeated builds sample the same bytes.

## Refreshing them from real data

1. Render the three months the demo uses into the git-ignored fixtures:

   ```bash
   REPORT_OUTPUT_DIR=scripts/showcase/.real/2026-09 \
   REPORT_SOURCE=listenbrainz \
   REPORT_USERNAME=luznygosc \
   REPORT_DISPLAY_NAME=mixtape.fm \
   REPORT_DATE_FROM=2026-09-01 \
   REPORT_DATE_TO=2026-09-30 \
   npm start -- --force
   ```

   Repeat with `2026-10` / `2026-10-01…2026-10-31` and
   `2026-11` / `2026-11-01…2026-11-30`. On PowerShell set the same names with
   `$env:… = "…"` first.

2. Build the showcase from those reports:

   ```bash
   node scripts/showcase/build.mjs --from .real --assets
   ```

   The script rewrites `userInfo.username` to `mixtape.fm`, renders the hero plus
   the serif and mono gallery variants from the newest month, and then renders
   the nine demo looks from `web/lib/showcase-demo.js`. `typst` and `ffmpeg` must
   be on `PATH`. Without `--assets` only the hero and the gallery are rendered.

   If a month folder is missing, the demo is skipped with a warning (the hero and
   the gallery still build); if a cover no longer yields the palette recorded in
   the manifest, the build stops and prints the computed pair so the manifest can
   be updated.

3. Update the alt text in `web/app/page.jsx` if the numbers or the top items
   changed: the page describes the real scrobbles, listening time, artist and
   album counts, and the tags that appear in the crops.

4. Regenerate the social card (`npm run social`) because
   `web/public/opengraph-image.png` embeds `hero-report@2x.webp`.

5. Commit only the regenerated `.webp` files and the social PNGs.

## Privacy checklist

- [ ] `web/public/showcase/` contains `.webp` files only.
- [ ] No real username in the page source, the alt text, this README or the image
      metadata (`ffmpeg` writes no EXIF by default; check with
      `exiftool file.webp` if unsure).
- [ ] `scripts/showcase/.real/` and `scripts/showcase/.out/` are untracked
      (`git status` stays clean after a render).
- [ ] The alias is `mixtape.fm` in every crop and in the page copy.
- [ ] The only third-party content is album/artist artwork, which the generator
      already downloads for a user's own report; the demo shows covers of the
      demo account's most-played albums.

## Synthetic fallback

`node scripts/showcase/build.mjs` without `--from` still renders a completely
fictional month for the hero and the gallery (invented artists, albums and
tracks, one generated abstract SVG per entity from
`scripts/showcase/artwork.mjs`). It needs no network and no real report, so those
pictures can always be rebuilt from a clean checkout — but the committed hero,
crops and gallery come from the real-data run above, and the interactive demo is
skipped because it needs real album covers.

Check the crop offsets in `scripts/showcase/build.mjs` if the template layout
changed: the report is 2160×3840 px, so the `crop=W:H:X:Y` values are in that
space. The tag cloud is the first crop to re-check after a cloud change.
