# Landing showcase assets

These WebP files are **real renders of the real report template**, produced from a
real month of listening (November 2026) with the username replaced by the neutral
alias `mixtape.fm`. The artwork, the artists and the numbers are real; nobody's
username is shipped here.

Only the `.webp` files are committed. The report that produced them — listens,
downloaded artwork and `report.json` — lives in `scripts/showcase/.real/`, which
is git-ignored.

| File | Size | Used for |
| --- | --- | --- |
| `hero-report@1x.webp` | 540×960 | Hero phone frame (1×) and the gallery "Default" card |
| `hero-report@2x.webp` | 810×1440 | Hero phone frame (2×, `srcset`) |
| `stats-crop.webp` | 720×252 | "Numbers at a glance" panel |
| `mosaic-crop.webp` | 720×356 | "Top artists mosaic" panel |
| `tag-cloud-crop.webp` | 720×194 | "Tag cloud" panel |
| `variant-serif.webp` | 405×720 | Gallery: Playfair Display + Lora, amber accent |
| `variant-mono.webp` | 405×720 | Gallery: JetBrains Mono, mint accent |

Total weight: ~320 KB, under the 400 KB mobile / 700 KB desktop budget.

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
   directory. `typst` and `ffmpeg` must be on `PATH`.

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
