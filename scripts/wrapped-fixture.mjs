/**
 * Renders the yearly wrapped deck from a synthetic year — no account, no network.
 *
 * Usage: npm run wrapped:fixture
 *
 * Writes generated/wrapped-fixture/wrapped.typ and, when the typst CLI is
 * installed, compiles one PNG per slide and fails when a slide spilled onto a
 * second page.
 */

import fs from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

import { aggregateListeningData } from '../lib/aggregate.js';
import { config } from '../config.js';
import { formatListeningTime } from '../lib/duration.js';
import { createListen } from '../lib/listens.js';
import { buildWrapped } from '../lib/wrapped.js';
import { WRAPPED_SLIDE_COUNT, buildWrappedTypst } from '../lib/wrapped-template.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const YEAR = 2025;

const ARTISTS = [
  ['The Brian Jonestown Massacre', 'Their Satanic Majesties Second Request', ['Anemone', 'Straight Up and Down', 'Vacuum Boots']],
  ['Godspeed You! Black Emperor', 'Lift Your Skinny Fists Like Antennas to Heaven', ['Storm', 'Static', 'Sleep']],
  ['The Revolutionary Army of the Infant Jesus', 'The Sea of Tranquility', ['Bright Shadows', 'Lament', 'Procession']],
  ['Explosions in the Sky', 'The Earth Is Not a Cold Dead Place', ['The Only Moment We Were Alone', 'First Breath After Coma', 'Your Hand in Mine']],
  ['Autechre', 'Amber', ['Foil', 'Montreal', 'Nine']],
  ['Aphex Twin', 'Selected Ambient Works 85-92', ['Xtal', 'Tha', 'Ageispolis']],
  ['Björk', 'Homogenic', ['Jóga', 'Bachelorette', 'Hunter']],
  ['Massive Attack', 'Mezzanine', ['Teardrop', 'Angel', 'Inertia Creeps']],
  ['Portishead', 'Dummy', ['Roads', 'Sour Times', 'Glory Box']],
  ['Burial', 'Untrue', ['Archangel', 'Near Dark', 'Etched Headplate']],
  ['A Tribe Called Quest', 'The Low End Theory', ['Excursions', 'Check the Rhime', 'Verses from the Abstract']],
  ['Jamiroquai', 'Travelling Without Moving', ['Virtual Insanity', 'Cosmic Girl', 'Alright']],
];

function fixtureListens() {
  const listens = [];
  for (let month = 1; month <= 12; month += 1) {
    const plays = 45 + month * 7;
    for (let index = 0; index < plays; index += 1) {
      const [artist, album, tracks] = ARTISTS[(month + index) % ARTISTS.length];
      const listenedAt = new Date(
        YEAR,
        month - 1,
        (index * 5) % 28 + 1,
        (index * 7) % 24,
        (index * 13) % 60
      ).getTime();
      const listen = createListen({
        listenedAt,
        artist,
        album,
        track: tracks[index % tracks.length],
        durationMs: 150000 + (index % 5) * 45000,
        artworkUrl: null,
      });
      if (listen) listens.push(listen);
    }
  }
  return listens;
}

const TAG_CLOUD = (tags, { height, minSize = 24, maxSize = 72 }) => {
  const heightValue = height === 'auto' ? 'auto' : `${height}pt`;
  const blockHeight = height === 'auto' ? '' : `height: ${height}pt, `;
  return `#block(width: 100%, ${blockHeight}clip: true)[
  #word-cloud(
    (words: (${tags
      .map((tag) => `(text: ${JSON.stringify(tag.name)}, weight: ${Number(tag.count) || 0})`)
      .join(', ')})),
    width: 100%,
    height: ${heightValue},
    min-size: ${minSize}pt,
    max-size: ${maxSize}pt,
    padding: 0pt,
    color: auto,
  )
]`;
};

function main() {
  const listens = fixtureListens();
  const aggregate = aggregateListeningData(listens, {
    topArtistsLimit: 12,
    topAlbumsLimit: 12,
    topTracksLimit: 12,
  });
  const topTags = [
    { name: 'IDM', count: 40 },
    { name: 'ambient', count: 36 },
    { name: 'electronic', count: 32 },
    { name: 'trip-hop', count: 28 },
    { name: 'downtempo', count: 24 },
    { name: 'experimental', count: 22 },
    { name: 'post-rock', count: 20 },
    { name: 'shoegaze', count: 18 },
    { name: 'alternative rock', count: 16 },
    { name: 'art rock', count: 15 },
    { name: 'psychedelic rock', count: 14 },
    { name: 'indie rock', count: 13 },
    { name: 'house', count: 12 },
    { name: 'jazz', count: 11 },
    { name: 'soul', count: 10 },
    { name: 'hip hop', count: 9 },
    { name: 'funk', count: 8 },
    { name: 'krautrock', count: 7 },
    { name: 'progressive rock', count: 6 },
    { name: 'space rock', count: 6 },
    { name: 'dream pop', count: 5 },
    { name: 'slowcore', count: 5 },
    { name: 'post-punk', count: 4 },
    { name: 'acid jazz', count: 4 },
    { name: 'neo soul', count: 3 },
    { name: 'big beat', count: 3 },
    { name: 'breakbeat', count: 2 },
    { name: 'techno', count: 2 },
    { name: 'drum and bass', count: 1 },
    { name: 'jazz fusion', count: 1 },
  ];
  const summary = buildWrapped({ year: YEAR, listens, aggregate, topTags });

  const typst = buildWrappedTypst(
    {
      summary,
      userInfo: { username: 'fixture listener' },
      discovery: {
        suggestions: [
          {
            kind: 'artist',
            name: 'The Very Long Named Band From Outer Space',
            reason: 'Similar to The Brian Jonestown Massacre',
          },
          {
            kind: 'album',
            name: 'Lift Your Skinny Fists Like Antennas to Heaven',
            artist: 'Godspeed You! Black Emperor',
            year: 2000,
            reason: 'From Godspeed You! Black Emperor',
          },
          {
            kind: 'track',
            name: 'The Only Moment We Were Alone',
            artist: 'Explosions in the Sky',
            reason: 'Recommended because you played Explosions in the Sky all year',
          },
        ],
      },
    },
    {
      fontSpec: '"Inter"',
      secondarySpec: '"Inter"',
      bgColorHex: '#0f0f0f',
      textColor: 'ffffff',
      accentColorHex: config.colors.wrappedAccent,
      displayName: 'fixture listener',
      formatListening: (ms) => formatListeningTime(ms, 'auto'),
      renderTagCloud: TAG_CLOUD,
    }
  );

  const dir = path.join(ROOT, 'generated', 'wrapped-fixture');
  fs.mkdirSync(dir, { recursive: true });
  const typstFile = path.join(dir, 'wrapped.typ');
  fs.writeFileSync(typstFile, typst);
  console.log(`✅ Wrapped fixture template written: ${typstFile}`);
  console.log(`   ${WRAPPED_SLIDE_COUNT} slides, ${summary.plays} plays, ${summary.uniqueArtists} artists.`);

  try {
    execFileSync('typst', ['--version'], { stdio: 'ignore' });
  } catch {
    console.log('ℹ️  typst CLI not found — skipping the page-count render.');
    return;
  }

  for (const name of fs.readdirSync(dir)) {
    if (/^slide-\d+\.png$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
  }

  const args = ['compile', '--format', 'png'];
  const fontsDir = path.join(ROOT, 'fonts');
  if (fs.existsSync(fontsDir) && fs.readdirSync(fontsDir).length) {
    args.push('--font-path', fontsDir);
  }
  args.push(typstFile, path.join(dir, 'slide-{p}.png'));
  execFileSync('typst', args, { stdio: 'inherit' });

  const slides = fs.readdirSync(dir).filter((name) => /^slide-\d+\.png$/.test(name));
  if (slides.length !== WRAPPED_SLIDE_COUNT) {
    throw new Error(
      `The fixture rendered ${slides.length} pages but the deck has ${WRAPPED_SLIDE_COUNT} slides; ` +
        'a slide overflows its page.'
    );
  }
  console.log(`✅ ${slides.length} slides rendered without a page spill.`);
}

try {
  main();
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}
