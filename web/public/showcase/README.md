# Landing showcase assets

These WebP files are **real renders of the real report template**, produced from a
completely fictional month of listening (`mixtape.fm`, November 2026). No
visitor's or owner's history is shipped here: the data and the artwork live in
`scripts/showcase/build.mjs` and `scripts/showcase/artwork.mjs`.

Every artist, album and track in the showcase gets its own generated SVG
(`artist-velvet-harbour.svg`, `album-harbour-lights.svg`,
`track-tidewater.svg`, …): abstract gradients and shapes seeded by the name, so a
tile always matches the label printed next to it, no two tiles are identical and
no real artist portrait or cover is reused. Nothing is read from
`generated/assets/`, so the showcase can be rebuilt from a clean checkout.

| File | Size | Used for |
| --- | --- | --- |
| `hero-report@1x.webp` | 540×960 | Hero phone frame (1×) and the gallery "Default" card |
| `hero-report@2x.webp` | 810×1440 | Hero phone frame (2×, `srcset`) |
| `stats-crop.webp` | 720×252 | "Numbers at a glance" panel |
| `mosaic-crop.webp` | 720×356 | "Top artists mosaic" panel |
| `tag-cloud-crop.webp` | 720×194 | "Tag cloud" panel |
| `variant-serif.webp` | 405×720 | Gallery: Playfair Display + Lora, amber accent |
| `variant-mono.webp` | 405×720 | Gallery: JetBrains Mono, mint accent |

Total weight: ~150 KB, under the 400 KB mobile / 700 KB desktop budget.

## Refreshing them

1. Run:

   ```bash
   node scripts/showcase/build.mjs --assets
   ```

   The script writes the generated artwork and a synthetic `report.json`, renders
   the template three times (default, serif, mono) into `scripts/showcase/.out/`,
   and crops/scales them with `ffmpeg` into this directory. `typst` and `ffmpeg`
   must be on `PATH`. A prior real render is not needed.
2. Check the crop offsets in `scripts/showcase/build.mjs` if the template layout
   changed: the report is 2160×3840 px, so the `crop=W:H:X:Y` values are in that
   space.
3. Commit the regenerated `.webp` files. `scripts/showcase/.out/` is git-ignored.
