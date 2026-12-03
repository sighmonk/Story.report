#!/usr/bin/env node
/**
 * Builds the static social assets from the brand vectors:
 *
 *   web/public/opengraph-image.png   1200×630  (Open Graph + Twitter card)
 *   web/public/icon-512.png           512×512  (manifest / high-DPI icon)
 *   web/public/apple-icon.png        180×180   (apple-touch-icon)
 *
 * The card is composed in Typst — the same binary the report already needs — so
 * the repo gains no image library. The rasterised PNG is then re-compressed
 * losslessly with `ffmpeg` (`-compression_level 9`): the report crop is
 * photographic, and Typst's default deflate level leaves the card ~25 % larger
 * than the crawler budget. The PNGs are committed; re-run `npm run social` after
 * a brand or showcase change and commit the result.
 *
 * Run with:
 *   npm run social
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const socialDir = path.join(root, 'scripts', 'social');
const publicDir = path.join(root, 'web', 'public');
const fontsDir = process.env.REPORT_FONTS_DIR || path.join(root, 'fonts');

const CARD_MAX_BYTES = 300 * 1024;

const TARGETS = [
  { file: 'opengraph-image.png', source: 'card.typ', width: 1200, height: 630 },
  { file: 'icon-512.png', source: 'icon.typ', width: 512, height: 512, input: { size: '512' } },
  { file: 'apple-icon.png', source: 'icon.typ', width: 180, height: 180, input: { size: '180' } },
];

const INPUTS = [
  path.join(root, 'web', 'public', 'brand', 'wordmark.svg'),
  path.join(root, 'web', 'public', 'brand', 'mark.svg'),
  path.join(root, 'web', 'public', 'showcase', 'hero-report@2x.webp'),
];

function fail(message) {
  console.error(`❌ ${message}`);
  process.exit(1);
}

function pngSize(file) {
  const buffer = fs.readFileSync(file);
  const isPng = buffer.length >= 24 && buffer.readUInt32BE(12) === 0x49484452; // "IHDR"
  if (!isPng) fail(`${path.relative(root, file)} is not a PNG`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function compile(target) {
  const args = ['compile', '--ppi', '72', '--root', root];
  if (fs.existsSync(fontsDir)) args.push('--font-path', fontsDir);
  for (const [key, value] of Object.entries(target.input || {})) {
    args.push('--input', `${key}=${value}`);
  }
  args.push(path.join(socialDir, target.source), path.join(publicDir, target.file));

  const result = spawnSync('typst', args, { stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    fail(`typst failed for ${target.file}. Install Typst from https://github.com/typst/typst/releases.`);
  }
}

const missing = INPUTS.filter((file) => !fs.existsSync(file));
if (missing.length > 0) {
  missing.forEach((file) => console.error(`   missing: ${path.relative(root, file)}`));
  fail('Social assets need the committed brand vectors and the showcase render.');
}

/** Re-encodes a PNG with the maximum deflate level, pixel for pixel. */
function recompressPng(file) {
  const temp = `${file}.tmp.png`;
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-compression_level', '9', temp]);
  } catch {
    fail('ffmpeg could not re-compress the social PNG. Install ffmpeg and retry.');
  }
  fs.renameSync(temp, file);
}

for (const target of TARGETS) {
  compile(target);

  const output = path.join(publicDir, target.file);
  if (target.file === 'opengraph-image.png') recompressPng(output);
  const size = pngSize(output);
  if (size.width !== target.width || size.height !== target.height) {
    fail(`${target.file} is ${size.width}×${size.height}, expected ${target.width}×${target.height}`);
  }

  const bytes = fs.statSync(output).size;
  if (target.file === 'opengraph-image.png' && bytes > CARD_MAX_BYTES) {
    fail(`opengraph-image.png is ${Math.round(bytes / 1024)} KB; keep it under ${CARD_MAX_BYTES / 1024} KB`);
  }

  console.log(`✅ web/public/${target.file} — ${size.width}×${size.height}, ${Math.round(bytes / 1024)} KB`);
}
