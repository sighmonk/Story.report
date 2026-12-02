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

function key(name) {
  return name.toLowerCase().replace(/\s+/g, ' ');
}

function buildListens() {
  const listens = [];
  const daysInMonth = new Date(MONTH.year, MONTH.month, 0).getDate();

  for (let index = 0; index < TOTAL_LISTENS; index += 1) {
    const artistIndex = index % ARTISTS.length;
    const day = 1 + Math.floor((index * daysInMonth) / TOTAL_LISTENS);
    const hour = 7 + ((index * 7) % 17);
    const minute = (index * 13) % 60;
    const listenedAt = new Date(
      MONTH.year,
      MONTH.month - 1,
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

function buildReport(artwork) {
  const listens = buildListens();
  const perArtist = ARTISTS.map((name, index) => ({
    rank: index + 1,
    key: key(name),
    name,
    playcount: 420 - index * 27,
    artistMbids: [],
    imagePath: artwork.artists[name] || null,
  }));

  return {
    generatedAt: new Date(MONTH.year, MONTH.month, 1).toISOString(),
    source: 'listenbrainz',
    monthRange: {
      from: Math.floor(new Date(MONTH.year, MONTH.month - 1, 1, 0, 0, 0).getTime() / 1000),
      to: Math.floor(new Date(MONTH.year, MONTH.month, 0, 23, 59, 59).getTime() / 1000),
      label: '01 Nov 2026 - 30 Nov 2026',
    },
    userInfo: { username: ALIAS, totalListens: 48210 },
    listens,
    listeningData: {
      monthlyScrobbles: TOTAL_LISTENS,
      uniqueTracks: 412,
      uniqueArtists: 96,
      uniqueAlbums: 138,
      topArtists: perArtist,
      topAlbum: {
        rank: 1,
        key: `${key(ARTISTS[0])}|||${ALBUMS[0]}`,
        name: ALBUMS[0],
        artist: ARTISTS[0],
        playcount: 310,
        albumMbid: null,
      },
      topTrack: {
        rank: 1,
        key: `${key(ARTISTS[0])}|||${TRACKS[0]}`,
        name: TRACKS[0],
        artist: ARTISTS[0],
        playcount: 64,
      },
      topTrackAlbumName: ALBUMS[0],
    },
    topTags: TAGS,
    topArtistsImages: perArtist.slice(0, 10).map((artist) => ({
      artist: artist.name,
      playcount: artist.playcount,
      imagePath: artist.imagePath,
    })),
    images: {
      artistImagePath: artwork.artists[ARTISTS[0]],
      albumImagePath: artwork.albums[ALBUMS[0]],
      trackImagePath: artwork.tracks[TRACKS[0]],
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

render();
renderVariants();
if (withAssets) writeAssets();
