#!/usr/bin/env node
/**
 * Renders the landing-page showcase.
 *
 * Two modes:
 *
 * - Default: a completely fictional report (invented artists, albums and tracks)
 *   with deterministic, generated artwork — one abstract picture per artist,
 *   album and track, so every tile matches the name printed next to it. Nothing
 *   from `generated/` is involved, so the showcase builds from a clean checkout.
 * - `--from <dir>`: a real report (`report.json` plus its `assets/`, e.g. written
 *   by `index.js` with `REPORT_OUTPUT_DIR`), so the screenshots show real
 *   artwork. The username is rewritten to `mixtape.fm` and every render uses that
 *   alias as the display name, so the pictures stay anonymous.
 *
 *   node scripts/showcase/build.mjs                              # synthetic fixture
 *   node scripts/showcase/build.mjs --from .real --assets         # real data
 *
 * Only the `.webp` files under `web/public/showcase/` are committed; the real
 * report, its listens and its artwork stay in the git-ignored `.real/` directory.
 * Requires `typst` and `ffmpeg` on PATH.
 */

import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { albumArtwork, artistArtwork, slug, trackArtwork } from './artwork.mjs';
import { DEMO_LOOKS } from '../../web/lib/showcase-demo.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const outDir = path.join(here, '.out');
const assetsDir = path.join(outDir, 'assets');
const publicDir = path.join(root, 'web', 'public', 'showcase');

const args = process.argv.slice(2);
const withAssets = args.includes('--assets');
const fromFlag = args.indexOf('--from');
// A real report directory: `.out/real` is relative to this script's folder.
const fromDir = fromFlag === -1 ? null : path.resolve(here, args[fromFlag + 1] || '');

// The neutral alias that every committed screenshot shows instead of a username.
const ALIAS = 'mixtape.fm';

const ARTISTS = [
  'Velvet Harbour',
  'Nocturne Atlas',
  'Mira Sol',
  'Glass Orchard',
  'Kite Season',
  'Palewood',
  'Tamarind Sky',
  'Low Meridian',
  'Nova Ember',
  'Cold Lantern',
];
const ALBUMS = [
  'Harbour Lights',
  'Cartography',
  'Warm Static',
  'Orchard Glass',
  'Paper Weather',
  'Pale Wood',
  'Tamarind',
  'Meridian Line',
  'Ember Nova',
  'Lantern Room',
];
const TRACKS = [
  'Tidewater',
  'Northbound',
  'Static Bloom',
  'Greenhouse',
  'Paper Weather',
  'Sawdust',
  'Longitude',
  'Salt Flats',
  'Afterglow',
  'Cold Lantern',
];
const TAGS = [
  { name: 'dream pop', count: 486 },
  { name: 'shoegaze', count: 402 },
  { name: 'indie', count: 351 },
  { name: 'ambient', count: 288 },
  { name: 'electronic', count: 244 },
  { name: 'post-rock', count: 198 },
  { name: 'chillwave', count: 167 },
  { name: 'alternative', count: 143 },
  { name: 'folk', count: 121 },
  { name: 'synthpop', count: 96 },
];

const MONTH = { year: 2026, month: 11 }; // November 2026, local time
const TOTAL_LISTENS = 1580;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function key(name) {
  return name.toLowerCase().replace(/\s+/g, ' ');
}

function monthRangeFor({ year, month }) {
  const daysInMonth = new Date(year, month, 0).getDate();
  return {
    from: Math.floor(new Date(year, month - 1, 1, 0, 0, 0).getTime() / 1000),
    to: Math.floor(new Date(year, month, 0, 23, 59, 59).getTime() / 1000),
    label: `01 ${MONTH_NAMES[month - 1]} ${year} - ${String(daysInMonth).padStart(2, '0')} ${MONTH_NAMES[month - 1]} ${year}`,
  };
}

function buildListens({ month = MONTH, totalListens = TOTAL_LISTENS, rotation = 0 } = {}) {
  const listens = [];
  const daysInMonth = new Date(month.year, month.month, 0).getDate();

  for (let index = 0; index < totalListens; index += 1) {
    const artistIndex = (index + rotation) % ARTISTS.length;
    const day = 1 + Math.floor((index * daysInMonth) / totalListens);
    const hour = 7 + ((index * 7) % 17);
    const minute = (index * 13) % 60;
    const listenedAt = new Date(
      month.year,
      month.month - 1,
      Math.min(day, daysInMonth),
      hour,
      minute
    ).getTime();

    listens.push({
      listenedAt,
      artist: ARTISTS[artistIndex],
      artistKey: key(ARTISTS[artistIndex]),
      album: ALBUMS[artistIndex],
      albumKey: `${key(ARTISTS[artistIndex])}|||${ALBUMS[artistIndex]}`,
      track: TRACKS[artistIndex],
      trackKey: `${key(ARTISTS[artistIndex])}|||${TRACKS[artistIndex]}`,
      durationMs: 180000 + ((index * 37) % 140) * 1000,
      artworkUrl: null,
    });
  }

  listens.sort((left, right) => left.listenedAt - right.listenedAt);
  return listens;
}

function buildReport(artwork, { month = MONTH, rotation = 0, totalListens = TOTAL_LISTENS } = {}) {
  const listens = buildListens({ month, rotation, totalListens });
  // Rotating the artist list gives each demo look a different top album while
  // keeping the same fictional catalogue and generated artwork.
  const slots = ARTISTS.map((_, index) => (index + rotation) % ARTISTS.length);
  const perArtist = slots.map((slot, index) => ({
    rank: index + 1,
    key: key(ARTISTS[slot]),
    name: ARTISTS[slot],
    playcount: 420 - index * 27,
    artistMbids: [],
    imagePath: artwork.artists[ARTISTS[slot]] || null,
  }));
  const topSlot = slots[0];

  return {
    generatedAt: new Date(month.year, month.month, 1).toISOString(),
    source: 'listenbrainz',
    monthRange: monthRangeFor(month),
    userInfo: { username: ALIAS, totalListens: 48210 },
    listens,
    listeningData: {
      monthlyScrobbles: totalListens,
      uniqueTracks: 412,
      uniqueArtists: 96,
      uniqueAlbums: 138,
      topArtists: perArtist,
      topAlbum: {
        rank: 1,
        key: `${key(ARTISTS[topSlot])}|||${ALBUMS[topSlot]}`,
        name: ALBUMS[topSlot],
        artist: ARTISTS[topSlot],
        playcount: 310,
        albumMbid: null,
      },
      topTrack: {
        rank: 1,
        key: `${key(ARTISTS[topSlot])}|||${TRACKS[topSlot]}`,
        name: TRACKS[topSlot],
        artist: ARTISTS[topSlot],
        playcount: 64,
      },
      topTrackAlbumName: ALBUMS[topSlot],
    },
    topTags: TAGS,
    topArtistsImages: perArtist.slice(0, 10).map((artist) => ({
      artist: artist.name,
      playcount: artist.playcount,
      imagePath: artist.imagePath,
    })),
    images: {
      artistImagePath: artwork.artists[ARTISTS[topSlot]],
      albumImagePath: artwork.albums[ALBUMS[topSlot]],
      trackImagePath: artwork.tracks[TRACKS[topSlot]],
    },
  };
}

const ARTWORK = [
  ...ARTISTS.map((name) => ({ file: `artist-${slug(name)}.svg`, svg: artistArtwork(name) })),
  ...ALBUMS.map((name) => ({ file: `album-${slug(name)}.svg`, svg: albumArtwork(name) })),
  ...TRACKS.map((name) => ({ file: `track-${slug(name)}.svg`, svg: trackArtwork(name) })),
];

/** Writes one generated SVG per fictional entity and returns its report paths. */
function generateArtwork() {
  for (const item of ARTWORK) {
    fs.writeFileSync(path.join(assetsDir, item.file), item.svg);
  }
  const toPath = (file) => `assets/${file}`;
  return {
    artists: Object.fromEntries(ARTISTS.map((name) => [name, toPath(`artist-${slug(name)}.svg`)])),
    albums: Object.fromEntries(ALBUMS.map((name) => [name, toPath(`album-${slug(name)}.svg`)])),
    tracks: Object.fromEntries(TRACKS.map((name) => [name, toPath(`track-${slug(name)}.svg`)])),
  };
}

function render() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });

  if (fromDir) copyRealReport();
  else writeSyntheticReport();

  const result = spawnSync(process.execPath, [path.join(root, 'index.js')], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      REPORT_OUTPUT_DIR: outDir,
      REPORT_SOURCE: 'listenbrainz',
      REPORT_DISPLAY_NAME: ALIAS,
      REPORT_FONT: 'Inter',
      REPORT_FONT_SECONDARY: 'Inter',
      REPORT_BG: '#0f0f0f',
      REPORT_ACCENT: '#00d9ff',
      REPORT_FOOTER_TEXT: 'Generated by Story.report',
    },
  });

  if (result.status !== 0) {
    console.error('❌ index.js failed to render the showcase report.');
    process.exit(result.status || 1);
  }
}

function writeSyntheticReport() {
  const artwork = generateArtwork();
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(buildReport(artwork), null, 2));
}

/**
 * Copies a real report and its artwork into `.out/` and replaces the username
 * with the alias. The listens and the artwork are the owner's own data, so the
 * directory stays git-ignored and only the rendered WebP files are committed.
 */
function copyRealReport() {
  if (fromDir.startsWith(outDir + path.sep)) {
    console.error('❌ The --from directory must live outside .out/, which is wiped on every run.');
    process.exit(1);
  }

  const sourceReport = path.join(fromDir, 'report.json');
  if (!fs.existsSync(sourceReport)) {
    console.error(`❌ No report.json in ${fromDir}. Render one first (see README).`);
    process.exit(1);
  }

  const report = JSON.parse(fs.readFileSync(sourceReport, 'utf-8'));
  report.userInfo = { ...(report.userInfo || {}), username: ALIAS };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  const sourceAssets = path.join(fromDir, 'assets');
  if (fs.existsSync(sourceAssets)) {
    fs.cpSync(sourceAssets, assetsDir, { recursive: true });
  } else {
    console.warn(`⚠️  No assets/ in ${fromDir}; the report renders without artwork.`);
  }

  const missing = ['artistImagePath', 'albumImagePath', 'trackImagePath'].filter(
    (key) => report.images?.[key] && !fs.existsSync(path.join(outDir, report.images[key]))
  );
  if (missing.length) console.warn(`⚠️  Missing artwork for: ${missing.join(', ')}`);

  console.log(`✅ Using the real report from ${path.relative(here, fromDir) || '.'}`);
}

// Two extra looks so the landing page can show that the same month can be
// styled differently without changing the content.
const VARIANTS = [
  {
    name: 'serif',
    env: { REPORT_FONT: 'Playfair Display', REPORT_FONT_SECONDARY: 'Lora', REPORT_BG: '#1a1410', REPORT_ACCENT: '#e8b06a' },
  },
  {
    name: 'mono',
    env: { REPORT_FONT: 'JetBrains Mono', REPORT_FONT_SECONDARY: 'JetBrains Mono', REPORT_BG: '#050f16', REPORT_ACCENT: '#48f0c0' },
  },
];

function renderVariants() {
  for (const variant of VARIANTS) {
    const dir = path.join(outDir, 'variants', variant.name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(outDir, 'report.json'), path.join(dir, 'report.json'));
    fs.cpSync(assetsDir, path.join(dir, 'assets'), { recursive: true });

    const result = spawnSync(process.execPath, [path.join(root, 'index.js')], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        REPORT_OUTPUT_DIR: dir,
        REPORT_SOURCE: 'listenbrainz',
        REPORT_DISPLAY_NAME: ALIAS,
        REPORT_BG: '#0f0f0f',
        REPORT_ACCENT: '#00d9ff',
        REPORT_FOOTER_TEXT: 'Generated by Story.report',
        ...variant.env,
      },
    });

    if (result.status !== 0) {
      console.error(`❌ index.js failed to render the ${variant.name} variant.`);
      process.exit(result.status || 1);
    }
  }
}

/**
 * The interactive landing demo: three looks from three synthetic months, each
 * rendered once per accent variant (the top album that would drive the palette).
 * Everything stays inside `.out/demo/<look>/<variant>/`; only the WebP files are
 * committed.
 */
function renderDemo() {
  const artwork = generateArtwork();

  for (const look of DEMO_LOOKS) {
    const lookDir = path.join(outDir, 'demo', look.id);
    fs.rmSync(lookDir, { recursive: true, force: true });
    fs.mkdirSync(lookDir, { recursive: true });

    const report = buildReport(artwork, {
      month: look.month,
      rotation: look.rotation,
      totalListens: look.totalListens,
    });

    for (const variant of look.variants) {
      const dir = path.join(lookDir, variant.id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
      fs.cpSync(assetsDir, path.join(dir, 'assets'), { recursive: true });

      const result = spawnSync(process.execPath, [path.join(root, 'index.js')], {
        cwd: root,
        stdio: 'inherit',
        env: {
          ...process.env,
          REPORT_OUTPUT_DIR: dir,
          REPORT_SOURCE: 'listenbrainz',
          REPORT_DISPLAY_NAME: ALIAS,
          REPORT_FONT: look.font,
          REPORT_FONT_SECONDARY: look.fontSecondary,
          REPORT_BG: look.background,
          REPORT_ACCENT: variant.accent,
          REPORT_MOSAIC_ARTIST_COUNT: String(look.mosaicArtistCount),
          REPORT_FOOTER_TEXT: 'Generated by Story.report',
        },
      });

      if (result.status !== 0) {
        console.error(`❌ index.js failed to render the ${look.id}/${variant.id} demo look.`);
        process.exit(result.status || 1);
      }
    }
  }
}

// Crop regions of the 1080x1920 report, chosen so each picture shows a real
// block of the layout instead of a scaled-down whole page.
const ASSETS = [
  { name: 'hero-report@1x.webp', source: 'report.png', filter: 'scale=540:-1' },
  { name: 'hero-report@2x.webp', source: 'report.png', filter: 'scale=810:-1' },
  { name: 'stats-crop.webp', source: 'report.png', filter: 'crop=2000:700:80:270,scale=720:-1' },
  { name: 'mosaic-crop.webp', source: 'report.png', filter: 'crop=2000:990:80:1010,scale=720:-1' },
  { name: 'tag-cloud-crop.webp', source: 'report.png', filter: 'crop=2000:540:80:3120,scale=720:-1' },
  ...VARIANTS.map((variant) => ({
    name: `variant-${variant.name}.webp`,
    source: path.join('variants', variant.name, 'report.png'),
    filter: 'scale=405:-1',
  })),
];

function writeAssets() {
  fs.mkdirSync(publicDir, { recursive: true });
  for (const asset of ASSETS) {
    const input = path.join(outDir, asset.source);
    const output = path.join(publicDir, asset.name);
    execFileSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-i', input, '-vf', asset.filter, '-quality', '82', output],
      { stdio: 'inherit' }
    );
    console.log(`✅ ${path.relative(root, output)} (${Math.round(fs.statSync(output).size / 1024)} KB)`);
  }
}

/** Scales each demo render to card size and crops an artwork swatch per accent. */
function writeDemoAssets() {
  fs.mkdirSync(publicDir, { recursive: true });
  for (const look of DEMO_LOOKS) {
    for (const [index, variant] of look.variants.entries()) {
      const input = path.join(outDir, 'demo', look.id, variant.id, 'report.png');

      const screenshot = path.join(publicDir, `demo-${look.id}-${variant.id}.webp`);
      execFileSync(
        'ffmpeg',
        ['-y', '-loglevel', 'error', '-i', input, '-vf', 'scale=360:-1', '-quality', '78', screenshot],
        { stdio: 'inherit' }
      );

      // Different mosaic tiles make the three swatches visually distinct; the
      // crop is artwork, not a flat accent block.
      const swatch = path.join(publicDir, `demo-${look.id}-${variant.id}-swatch.webp`);
      // report.png is rendered at 2x (2160x3840); the mosaic starts near y=1000.
      const swatchFilter = `crop=520:520:${160 + index * 500}:1000,scale=96:96`;
      execFileSync(
        'ffmpeg',
        ['-y', '-loglevel', 'error', '-i', input, '-vf', swatchFilter, '-quality', '82', swatch],
        { stdio: 'inherit' }
      );

      console.log(
        `✅ ${path.relative(root, screenshot)} (${Math.round(fs.statSync(screenshot).size / 1024)} KB), ` +
          `${path.relative(root, swatch)} (${Math.round(fs.statSync(swatch).size / 1024)} KB)`
      );
    }
  }
}

render();
renderVariants();
if (withAssets) {
  renderDemo();
  writeAssets();
  writeDemoAssets();
}
