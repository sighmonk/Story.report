# Landing showcase assets

These WebP files are **real renders of the real report template**, produced from a
completely fictional month of listening (`mixtape.fm`, November 2026). No
visitor's or owner's history is shipped here: the data lives in
`scripts/showcase/build.mjs`.

| File | Size | Used for |
| --- | --- | --- |
| `hero-report@1x.webp` | 540×960 | Hero phone frame (1×) and the gallery "Default" card |
| `hero-report@2x.webp` | 810×1440 | Hero phone frame (2×, `srcset`) |
| `stats-crop.webp` | 720×252 | "Numbers at a glance" panel |
| `mosaic-crop.webp` | 720×356 | "Top artists mosaic" panel |
| `tag-cloud-crop.webp` | 720×194 | "Tag cloud" panel |
| `variant-serif.webp` | 405×720 | Gallery: Playfair Display + Lora, amber accent |
| `variant-mono.webp` | 405×720 | Gallery: JetBrains Mono, mint accent |

Total weight: ~250 KB, under the 400 KB mobile / 700 KB desktop budget.

## Refreshing them

1. Render one real report first (`npm start`) so `generated/assets/` holds the
   artwork the showcase reuses.
2. Run:

   ```bash
   node scripts/showcase/build.mjs --assets
   ```

   The script writes a synthetic `report.json`, renders the template three times
   (default, serif, mono) into `scripts/showcase/.out/`, and crops/scales them
   with `ffmpeg` into this directory. `typst` and `ffmpeg` must be on `PATH`.
3. Check the crop offsets in `scripts/showcase/build.mjs` if the template layout
   changed: the report is 2160×3840 px, so the `crop=W:H:X:Y` values are in that
   space.
4. Commit the regenerated `.webp` files. `scripts/showcase/.out/` is git-ignored.
