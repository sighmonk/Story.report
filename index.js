import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import dotenv from 'dotenv';
import { config } from './config.js';
import { aggregateListeningData } from './lib/aggregate.js';
import { localDateWindow, toEpochSeconds } from './lib/date-range.js';
import { formatListeningTime, normalizeTimeUnit, summarizeListeningTime } from './lib/duration.js';
import { normalizeWordCloudTagCount, scaleWordCloudSizes } from './lib/wordcloud.js';
import { buildRhythm, topArtistConcentration } from './lib/rhythm.js';
import { createSource, resolveSourceName } from './lib/sources/index.js';
import { getBuffer } from './lib/sources/http.js';
import { buildWrapped, yearRange } from './lib/wrapped.js';

// Load environment variables
dotenv.config();

// Per-run credentials come from the web UI (REPORT_USERNAME / REPORT_API_KEY).
// The CLI reads them from .env, per source:
//   listenbrainz -> LISTENBRAINZ_USERNAME (no key needed)
//   lastfm       -> LASTFM_USERNAME + LASTFM_API_KEY (API key requires Pro)
// REPORT_LASTFM_* stay accepted so existing deployments keep working.
function resolveCredentials(sourceId) {
  const perRunUser = process.env.REPORT_USERNAME || process.env.REPORT_LASTFM_USERNAME || '';

  if (sourceId === 'listenbrainz') {
    return {
      username: perRunUser || process.env.LISTENBRAINZ_USERNAME || '',
      apiKey: '',
    };
  }

  return {
    username: perRunUser || process.env.LASTFM_USERNAME || '',
    apiKey:
      process.env.REPORT_API_KEY ||
      process.env.REPORT_LASTFM_API_KEY ||
      process.env.LASTFM_API_KEY ||
      '',
  };
}
// The web UI runs one render per browser and points this at a private directory
// (generated/runs/<runId>) so visitors never overwrite or read each other's
// report. The CLI keeps writing to ./generated.
const GENERATED_DIR = process.env.REPORT_OUTPUT_DIR
  ? path.resolve(process.env.REPORT_OUTPUT_DIR)
  : path.join(process.cwd(), 'generated');
// The yearly wrapped deck writes its artwork into its own assets/ directory, so
// this is reassigned by runWrapped() before it downloads anything.
let GENERATED_ASSETS_DIR = path.join(GENERATED_DIR, 'assets');
const GENERATED_JSON_FILE = path.join(GENERATED_DIR, 'report.json');

// Bundled Google Fonts (see scripts/fetch-fonts.js). Passed to Typst via
// --font-path so reports render consistently even on servers/containers that
// ship only a couple of system fonts.
const FONTS_DIR = process.env.REPORT_FONTS_DIR || path.join(process.cwd(), 'fonts');

// CLI flags
const FORCE_FETCH = process.argv.includes('--force');

// Environment overrides (used by the UI server)
const REPORT_OVERRIDES = {
  font: process.env.REPORT_FONT || null,
  fontSecondary: process.env.REPORT_FONT_SECONDARY || null,
  bg: process.env.REPORT_BG || null,
  accent: process.env.REPORT_ACCENT || null,
  footerText: process.env.REPORT_FOOTER_TEXT || null,
  dateFrom: process.env.REPORT_DATE_FROM || null,
  dateTo: process.env.REPORT_DATE_TO || null,
  mosaicArtistCount: parseInt(process.env.REPORT_MOSAIC_ARTIST_COUNT || '8', 10),
  // How many words the tag cloud draws (1…50, default 30).
  wordCloudTagCount: normalizeWordCloudTagCount(process.env.REPORT_WORDCLOUD_TAG_COUNT),
  enableMosaic: process.env.REPORT_ENABLE_MOSAIC !== 'false',
  enableStatistics: process.env.REPORT_ENABLE_STATISTICS !== 'false',
  enableTopItems: process.env.REPORT_ENABLE_TOP_ITEMS !== 'false',
  enableWordCloud: process.env.REPORT_ENABLE_WORDCLOUD !== 'false',
  // Optional modules, off by default so existing reports look unchanged.
  enableBusiestDay: process.env.REPORT_ENABLE_BUSIEST_DAY === 'true',
  enableRhythm: process.env.REPORT_ENABLE_RHYTHM === 'true',
  enableWeekday: process.env.REPORT_ENABLE_WEEKDAY === 'true',
  enableStreak: process.env.REPORT_ENABLE_STREAK === 'true',
  enableGenreBars: process.env.REPORT_ENABLE_GENRE_BARS === 'true',
  enableConcentration: process.env.REPORT_ENABLE_CONCENTRATION === 'true',
  textColorMode: process.env.REPORT_TEXT_COLOR_MODE || 'auto',
  // How the listening time is printed: auto (days + hours), hours or minutes.
  timeUnits: normalizeTimeUnit(process.env.REPORT_TIME_UNITS || 'auto'),
  // Optional label shown in the report header instead of the Last.fm username.
  displayName: process.env.REPORT_DISPLAY_NAME || null,
};

function ensureGeneratedDirectories() {
  fs.mkdirSync(GENERATED_ASSETS_DIR, { recursive: true });
}

function writeJsonReport(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function loadCachedReport() {
  if (fs.existsSync(GENERATED_JSON_FILE)) {
    console.log(`📂 Loading cached report from ${GENERATED_JSON_FILE}...`);
    const raw = fs.readFileSync(GENERATED_JSON_FILE, 'utf-8');
    return JSON.parse(raw);
  }
  return null;
}

function normalizeArray(value) {
  if (!value) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

// Relative luminance per WCAG (0-1, where 1 is brightest)
function getRelativeLuminance(hexColor) {
  const hex = hexColor.replace('#', '');
  const toLinear = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(hex.substr(0, 2), 16));
  const g = toLinear(parseInt(hex.substr(2, 2), 16));
  const b = toLinear(parseInt(hex.substr(4, 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// WCAG contrast ratio between two hex colors (1..21)
function getContrastRatio(hexA, hexB) {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Choose the text color (white/black) with the best contrast against the bg
function getTextColor(bgColor, textColorMode = 'auto') {
  if (textColorMode === 'light') return 'ffffff';
  if (textColorMode === 'dark') return '000000';

  // Auto mode: pick whichever of white/black gives the higher WCAG contrast
  const whiteRatio = getContrastRatio(bgColor, 'ffffff');
  const blackRatio = getContrastRatio(bgColor, '000000');
  return whiteRatio >= blackRatio ? 'ffffff' : '000000';
}

// Escape user-supplied text that is inserted into Typst markup content so it
// cannot change the template (e.g. a display name containing "#" or "[").
function escapeTypstMarkup(text) {
  return String(text).replace(/([\\#$\[\]*_`<>@])/g, '\\$1');
}

function previousMonthWindow(now = new Date()) {
  return {
    start: new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0),
    end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
  };
}

function getDateRange() {
  const customFrom = REPORT_OVERRIDES.dateFrom;
  const customTo = REPORT_OVERRIDES.dateTo;

  // Overrides are local dates (invariant 1); parsing them as UTC shifted the
  // window and the label by the offset in every timezone east of UTC.
  let window = customFrom && customTo ? localDateWindow(customFrom, customTo) : null;
  if (!window && (customFrom || customTo)) {
    console.warn(
      `⚠️  Ignoring invalid REPORT_DATE_FROM/REPORT_DATE_TO (${customFrom || '—'} → ${customTo || '—'}); using the previous calendar month.`
    );
  }
  if (!window) window = previousMonthWindow();

  const { start, end } = window;
  const formatter = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return {
    from: toEpochSeconds(start),
    to: toEpochSeconds(end),
    label: `${formatter.format(start)} - ${formatter.format(end)}`,
  };
}

function escapeTypstString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatTypstFontList(fontNames) {
  const uniqueFontNames = [...new Set(fontNames.filter(Boolean))];
  return `(${uniqueFontNames.map((fontName) => `"${escapeTypstString(fontName)}"`).join(', ')})`;
}

function resolveTypstFontSpec(requestedFont, monoFont) {
  const fontName = (requestedFont || '').trim();
  const normalized = fontName.toLowerCase();

  if (!fontName || normalized === 'default' || normalized === 'sans' || normalized === 'system') {
    return formatTypstFontList(['Segoe UI', 'Roboto', 'Open Sans', 'Lato', 'Libertinus Serif']);
  }

  if (normalized === 'mono' || normalized === 'monospace') {
    return formatTypstFontList([
      monoFont || 'Consolas',
      'Cascadia Mono',
      'Courier New',
      'JetBrains Mono',
      'Fira Code',
      'Roboto Mono',
      'Source Code Pro',
      'IBM Plex Mono',
      'DejaVu Sans Mono',
    ]);
  }

  if (normalized === 'serif') {
    return formatTypstFontList([
      'Georgia',
      'Times New Roman',
      'Playfair Display',
      'Merriweather',
      'Source Serif 4',
      'Lora',
      'Noto Serif',
    ]);
  }

  if (fontName.includes(',')) {
    return formatTypstFontList(fontName.split(',').map((part) => part.trim()));
  }

  // Single named font: provide Segoe UI as a fallback so a missing font
  // degrades gracefully instead of failing the Typst compile.
  return formatTypstFontList([fontName, 'Segoe UI']);
}

async function downloadImage(urls, baseFilename) {
  for (const candidateUrl of normalizeArray(urls).filter(Boolean)) {
    try {
      const buffer = await getBuffer(candidateUrl, { label: `artwork ${baseFilename}` });

      let extension = '.jpg';
      if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
        extension = '.png';
      } else if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
        extension = '.gif';
      } else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        extension = '.jpg';
      }

      const filename = `${baseFilename}${extension}`;
      const filepath = path.join(GENERATED_ASSETS_DIR, filename);
      fs.writeFileSync(filepath, buffer);
      return `assets/${filename}`;
    } catch {
      continue;
    }
  }

  return null;
}

/**
 * Generate a word-cloud using primaviz
 * Expects tagsWithCounts: Array<{ name: string, count: number }>
 * accentColor: hex color string (e.g., '#e8d5a3')
 * bgColor: hex background color string (e.g., '#0f0f0f')
 */
function generateTagCloud(
  tagsWithCounts,
  maxTags = 30,
  accentColor = '#e8d5a3',
  bgColor = '#0f0f0f',
  { minSize = 24, maxSize = 72, height = 'auto' } = {}
) {
  if (!tagsWithCounts || tagsWithCounts.length === 0) {
    return '';
  }

  // Calculate luminance to determine if background is light or dark
  const bgHex = bgColor.replace('#', '');
  const r = parseInt(bgHex.substr(0, 2), 16);
  const g = parseInt(bgHex.substr(2, 2), 16);
  const b = parseInt(bgHex.substr(4, 2), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const isDarkBg = luminance < 0.5;

  const topTags = tagsWithCounts.slice(0, maxTags);

  const wordEntries = topTags
    .map(({ name, count }) => `(text: "${name.replace(/"/g, '')}", weight: ${count})`)
    .join(',\n    ');

  // Generate palette based on accent color with varying opacity/lightness
  const generateAccentPalette = (count, countsArray = [], minC = 0, maxC = 0) => {
    const safeCount = Math.min(Math.max(count, 1), maxTags);
    const accentHex = accentColor.replace('#', '');
    const accentR = parseInt(accentHex.substr(0, 2), 16);
    const accentG = parseInt(accentHex.substr(2, 2), 16);
    const accentB = parseInt(accentHex.substr(4, 2), 16);

    // Get text color based on background brightness
    const textColor = isDarkBg ? '#ffffff' : '#000000';

    if (safeCount === 1) {
      return [{ accentColor, textColor }];
    }

    const minCountVal = typeof minC === 'number' ? minC : 0;
    const maxCountVal = typeof maxC === 'number' ? maxC : 0;

    return Array.from({ length: safeCount }, (_, i) => {
      const tagCount = countsArray && countsArray[i] ? countsArray[i] : 0;
      const weightNorm = maxCountVal === minCountVal ? 1 : (tagCount - minCountVal) / (maxCountVal - minCountVal);
      const norm = Math.max(0, Math.min(1, weightNorm));

      // Blend factor: larger tags (norm ~1) get closer to original accent (blend ~1)
      // smaller tags (norm ~0) get closer to mix target (white for light bg, black for dark bg)
      const blendFactor = 0.3 + 0.7 * norm; // ranges 0.3..1.0

      let rComp, gComp, bComp;
      if (isDarkBg) {
        // blend toward black
        rComp = Math.round(accentR * blendFactor);
        gComp = Math.round(accentG * blendFactor);
        bComp = Math.round(accentB * blendFactor);
      } else {
        // blend toward white (255)
        rComp = Math.round(accentR * blendFactor + 255 * (1 - blendFactor));
        gComp = Math.round(accentG * blendFactor + 255 * (1 - blendFactor));
        bComp = Math.round(accentB * blendFactor + 255 * (1 - blendFactor));
      }

      const hex = [rComp, gComp, bComp]
        .map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0'))
        .join('');

      return { accentColor: `#${hex}`, textColor };
    });
  };

  // Normalize tag counts so larger tags keep original color and smaller tags blend
  const counts = topTags.map(t => t.count || 0);
  const maxCount = Math.max(...counts);
  const minCount = Math.min(...counts);

  const paletteWithText = generateAccentPalette(topTags.length, counts, minCount, maxCount);
  const paletteEntries = paletteWithText
    .map(({ accentColor }) => `rgb("${accentColor}")`)
    .join(',\n        ');

  // Use text color from first entry (all are same for light/dark bg)
  const textColorForCloud = paletteWithText[0]?.textColor || '#ffffff';

  return `#word-cloud(
    (words: (
      ${wordEntries}
    )),
    height: ${height},
    width: 100%,
    min-size: ${minSize}pt,
    max-size: ${maxSize}pt,
    theme: (
      palette: (
        ${paletteEntries}
      ),
      text-color: rgb("${textColorForCloud}"),
    ),
  )`;
}

/**
 * Generate mosaic layout for top artists
 * Returns Typst grid code
 */
function generateArtistMosaic(topArtistsImages, mosaicCount, colors) {
  if (!topArtistsImages || topArtistsImages.length === 0) {
    return '';
  }

  const artists = topArtistsImages.slice(0, mosaicCount);
  if (artists.length === 0) {
    return '';
  }

  // Determine grid layout dynamically
  let cols = 4;
  let rows = 2;

  const cellSize = '1fr';
  const columnDef = Array(cols).fill(cellSize).join(', ');

  let mosaicElements = '';

  if (mosaicCount === 5) {
    // 5 artists pattern: outer grid with 2 columns, inner grid with 2x2 cells
    const bigArtist = artists[0];
    let bigArtistElement = '';
    
    if (bigArtist && bigArtist.imagePath) {
      bigArtistElement = `[#box(
    width: 100%,
    height: auto,
    clip: false,
  )[ #image("${bigArtist.imagePath}", width: 100%, height: auto, fit: "contain") ]]`;
    } else {
      bigArtistElement = `[#box(width: 100%, height: auto, fill: rgb("${colors.secondary}"), stroke: 1pt + rgb("${colors.secondary}"))]`;
    }

    let smallElements = '';
    for (let i = 1; i < 5; i++) {
      const artist = artists[i];
      if (artist && artist.imagePath) {
        smallElements += `
    [#box(
      width: 100%,
      height: auto,
      clip: false,
    )[ #image("${artist.imagePath}", width: 100%, height: auto, fit: "contain") ]],`;
      } else {
        smallElements += `
    [#box(width: 100%, height: auto, fill: rgb("${colors.secondary}"), stroke: 1pt + rgb("${colors.secondary}"))],`;
      }
    }

    return `#grid(
  columns: (1fr, 1fr),
  column-gutter: 8pt,
  ${bigArtistElement},
  grid(
    columns: (1fr, 1fr),
    column-gutter: 8pt,
    row-gutter: 8pt,
${smallElements}
  )
)`;

  } else {
    // 8 artists pattern (default) or other counts
    for (const artist of artists) {
      if (artist.imagePath) {
        mosaicElements += `
        [#box(
          width: 100%,
          height: auto,
          clip: false,
        )[ #image("${artist.imagePath}", width: 100%, fit: "contain") ]],`;
      } else {
        mosaicElements += `
  [#box(width: 100%, height: 100%, fill: rgb("${colors.secondary}"), stroke: 1pt + rgb("${colors.secondary}"))],`;
      }
    }

    // Add empty cells if needed to fill grid
    const totalCells = cols * rows; // currently fixed to 4x2 = 8
    for (let i = artists.length; i < totalCells; i++) {
      mosaicElements += `
  [],`;
    }

    return `#grid(
  columns: (${columnDef}),
  column-gutter: 8pt,
  row-gutter: 8pt,
  ${mosaicElements}
)`;
  }
}

/**
 * Typst for the optional modules (busiest day, streak, concentration, hour and
 * weekday strips, genre bars). Each block is skipped when its flag is off, so a
 * report without the new flags is byte-identical to before.
 *
 * Density rule: the insight cards share one three-column row, the hour and
 * weekday strips share one two-column row, and genre bars replace the word
 * cloud when both are enabled — that keeps the page on a single 1080×1920 sheet.
 */
export function buildOptionalModules({ rhythm, topTags, colors, accent, fontSecondaryVar }) {
  const muted = colors.textMuted;
  const secondary = colors.secondary;

  const card = (label, value, sub) => `
    [
      #box(width: 100%)[
        #text(size: 18pt, fill: rgb("${muted}"), font: ${fontSecondaryVar})[${label}]
        #v(1pt)
        #text(size: 28pt, weight: "bold")[${value}]
        #v(1pt)
        #text(size: 18pt, fill: rgb("${secondary}"), font: ${fontSecondaryVar})[${sub}]
      ]
    ]`;

  const cards = [];
  if (REPORT_OVERRIDES.enableBusiestDay && rhythm.busiest) {
    cards.push(
      card(
        'Busiest day',
        escapeTypstMarkup(rhythm.busiest.label),
        `${rhythm.busiest.plays} ${rhythm.busiest.plays === 1 ? 'play' : 'plays'}`
      )
    );
  }
  if (REPORT_OVERRIDES.enableStreak && rhythm.streak && rhythm.streak.days > 0) {
    cards.push(
      card(
        'Longest streak',
        `${rhythm.streak.days} ${rhythm.streak.days === 1 ? 'day' : 'days'}`,
        rhythm.streak.fromLabel === rhythm.streak.toLabel
          ? escapeTypstMarkup(rhythm.streak.fromLabel)
          : `${escapeTypstMarkup(rhythm.streak.fromLabel)} – ${escapeTypstMarkup(rhythm.streak.toLabel)}`
      )
    );
  }
  if (REPORT_OVERRIDES.enableConcentration && rhythm.concentration) {
    cards.push(
      card(
        'Your top 5 artists',
        `${Math.round(rhythm.concentration.share * 100)}% of plays`,
        `${rhythm.concentration.plays} of ${rhythm.concentration.total} plays`
      )
    );
  }

  const insights =
    cards.length > 0
      ? `#grid(
  columns: (${Array(cards.length).fill('1fr').join(', ')}),
  column-gutter: 24pt,
  align: left,
  ${cards.join(',\n')}
)

#v(14pt)
`
      : '';

  const bars = (values, height) => {
    const max = Math.max(...values, 1);
    return values
      .map((value, index) => {
        const isPeak = value > 0 && value === max;
        const barHeight = value ? Math.max(4, Math.round((value / max) * height)) : 2;
        const fill = isPeak ? accent : secondary;
        return `rect(width: 100%, height: ${barHeight}pt, radius: 2pt, fill: rgb("${fill}"))`;
      })
      .join(',\n');
  };

  const chart = (title, values, height, labels) => `
  [
    #text(size: 18pt, fill: rgb("${muted}"), font: ${fontSecondaryVar})[${title}]
    #v(3pt)
    #grid(columns: (1fr,)*${values.length}, column-gutter: 3pt, align: bottom,
      ${bars(values, height)}
    )
    #v(1pt)
    #grid(columns: (1fr,)*${labels.length}, align: center,
      ${labels.map((label) => `text(size: 12pt, fill: rgb("${muted}"), font: ${fontSecondaryVar})[${label}]`).join(',\n      ')}
    )
  ]`;

  const charts = [];
  if (REPORT_OVERRIDES.enableRhythm && rhythm.hours?.length === 24) {
    const labels = Array.from({ length: 24 }, (_, hour) =>
      ['00', '06', '12', '18', '23'].includes(String(hour).padStart(2, '0'))
        ? String(hour).padStart(2, '0')
        : ''
    );
    charts.push(chart('Plays by hour', rhythm.hours, 40, labels));
  }
  if (REPORT_OVERRIDES.enableWeekday && rhythm.weekdays?.length === 7) {
    charts.push(chart('Plays by weekday', rhythm.weekdays, 40, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']));
  }

  const barsBlock =
    charts.length > 0
      ? `#grid(
  columns: (${charts.map(() => '1fr').join(', ')}),
  column-gutter: 28pt,
  ${charts.join(',\n')}
)

      #v(14pt)
`
      : '';

  const genrePeak = Math.max(...(Array.isArray(topTags) ? topTags : []).map((entry) => entry.count), 1);
  const genreCells = (Array.isArray(topTags) ? topTags : [])
    .slice(0, 4)
    .flatMap((tag) => {
      const percent = Math.max(4, Math.round((tag.count / genrePeak) * 100));
      return [
        `[#text(size: 20pt)[${escapeTypstMarkup(tag.name)}]]`,
        `[#box(width: 100%)[#rect(width: ${percent}%, height: 10pt, radius: 5pt, fill: rgb("${accent}"))]]`,
        `[#text(size: 18pt, fill: rgb("${secondary}"), font: ${fontSecondaryVar})[${tag.count}]]`,
      ];
    });

  const genres =
    REPORT_OVERRIDES.enableGenreBars && genreCells.length > 0
      ? `#text(size: 22pt, weight: "bold", fill: rgb("${muted}"), font: ${fontSecondaryVar})[Top genres]

#v(4pt)

#grid(columns: (190pt, 1fr, 76pt), column-gutter: 14pt, row-gutter: 10pt, align: horizon,
  ${genreCells.join(',\n  ')}
)

#v(8pt)
`
      : '';

  return { insights, bars: barsBlock, genres };
}

export function generateTypstTemplate(data) {
  console.log('🎨 Generating Story.report Typst template...');

  const {
    username,
    monthlyScrobbles,
    uniqueTracks,
    uniqueArtists,
    uniqueAlbums,
    topArtist,
    topAlbum,
    topTrack,
    topTags,
    topArtistsImages,
    dateRange,
    artistImagePath,
    albumImagePath,
    trackImagePath,
    footerText,
    listeningTime,
    listeningTimeEstimated,
    rhythm,
  } = data;

  // Use config for margins, fonts, icons and colors
  const { page, typography, icons } = config;
  let { colors } = config;
  // Primary font drives the base text; the secondary font is used for labels,
  // captions and other supporting text. Both default to the same family.
  const primaryFontValue = REPORT_OVERRIDES.font || typography.font;
  const secondaryFontValue = REPORT_OVERRIDES.fontSecondary || typography.fontSecondary || primaryFontValue;
  const font = resolveTypstFontSpec(primaryFontValue, typography.monoFont);
  const secondaryFont = resolveTypstFontSpec(secondaryFontValue, typography.monoFont);

  // Calculate adaptive text color based on background luminance
  const bgColorHex = REPORT_OVERRIDES.bg || config.colors.background || '#0f0f0f';
  const textColor = getTextColor(bgColorHex, REPORT_OVERRIDES.textColorMode);
  colors = {
    ...colors,
    text: textColor,
    textMuted: textColor,
    background: bgColorHex,
    secondary: REPORT_OVERRIDES.accent || config.colors.secondary || '#e8d5a3',
  };

  // Optional modules need vertical room, so the base report tightens the top
  // items and the word cloud when any of them is on (see the density rule above
  // buildOptionalModules).
  const optionalModulesEnabled = Boolean(
    REPORT_OVERRIDES.enableBusiestDay ||
      REPORT_OVERRIDES.enableRhythm ||
      REPORT_OVERRIDES.enableWeekday ||
      REPORT_OVERRIDES.enableStreak ||
      REPORT_OVERRIDES.enableGenreBars ||
      REPORT_OVERRIDES.enableConcentration
  );
  const optionalModuleCount = [
    REPORT_OVERRIDES.enableBusiestDay,
    REPORT_OVERRIDES.enableRhythm,
    REPORT_OVERRIDES.enableWeekday,
    REPORT_OVERRIDES.enableStreak,
    REPORT_OVERRIDES.enableGenreBars,
    REPORT_OVERRIDES.enableConcentration,
  ].filter(Boolean).length;
  // One module still fits next to the full mosaic; two or more switch to the
  // compact layout (see the density rule below).
  const denseModules = optionalModuleCount > 1;
  const topItemImageWidth = optionalModulesEnabled ? 112 : 144;

  // Density rule: optional modules need room, so with more than one enabled the
  // mosaic shrinks to one row of four artists (the first row the user picked).
  const mosaicCount = Math.min(
    REPORT_OVERRIDES.mosaicArtistCount || 8,
    denseModules ? 4 : 10
  );

  // Build image elements - use relative paths directly
  let artistImageElement = '';
  if (artistImagePath) {
    artistImageElement = `image("${artistImagePath}", width: ${topItemImageWidth}pt),`;
  }

  let albumImageElement = '';
  if (albumImagePath) {
    albumImageElement = `image("${albumImagePath}", width: ${topItemImageWidth}pt),`;
  }

  let trackImageElement = '';
  if (trackImagePath) {
    trackImageElement = `image("${trackImagePath}", width: ${topItemImageWidth}pt),`;
  }

  // avatar support removed

  // Generate tag cloud (primaviz) with accent color. The count comes from the
  // visitor (1…50, default 30); when optional modules share the page the cloud
  // stays capped and its font range shrinks so the report stays one page.
  const accentColorHex = REPORT_OVERRIDES.accent || config.colors.secondary || '#e8d5a3';
  const wordCloudCount = optionalModulesEnabled
    ? Math.min(REPORT_OVERRIDES.wordCloudTagCount, 20)
    : REPORT_OVERRIDES.wordCloudTagCount;
  const wordCloudSizes = optionalModulesEnabled
    ? scaleWordCloudSizes(wordCloudCount, { minSize: 16, maxSize: 40, baseCount: 12 })
    : scaleWordCloudSizes(wordCloudCount, { minSize: 24, maxSize: 72, baseCount: 20 });
  const tagCloud = generateTagCloud(
    topTags,
    wordCloudCount,
    accentColorHex,
    bgColorHex,
    {
      ...wordCloudSizes,
      height: optionalModulesEnabled ? (denseModules ? '130pt' : '140pt') : 'auto',
    }
  );

  // Generate artist mosaic (only if enabled)
  let artistMosaic = '';
  if (REPORT_OVERRIDES.enableMosaic) {
    artistMosaic = generateArtistMosaic(topArtistsImages, mosaicCount, colors);
  }

  // Process footer text - preserve empty/null values
  let footerTextSafe = null;
  if (footerText && typeof footerText === 'string' && footerText.trim()) {
    footerTextSafe = footerText.replace(/"/g, '\\"');
  }

  // Optional modules share rows so they fit one page (see buildOptionalModules).
  const modules = buildOptionalModules({
    rhythm,
    topTags,
    colors,
    accent: accentColorHex,
    fontSecondaryVar: 'font-secondary',
  });
  const hasOptionalModules = Boolean(modules.insights || modules.bars || modules.genres);

  const template = `#import "@preview/primaviz:0.6.0": word-cloud
#import "@preview/fontawesome:0.6.0": *

#set page(
  width: ${page.width},
  height: ${page.height},
  margin: (
    top: ${page.margin.top},
    bottom: ${page.margin.bottom},
    left: ${page.margin.left},
    right: ${page.margin.right},
  ),
  fill: rgb("${colors.background}"),
)
#set text(font: ${font}, fill: rgb("${colors.text}"))
#let font-secondary = ${secondaryFont}

// Header: Username and date range
#align(right)[
  #text(size: 32pt, fill: rgb("${colors.textMuted}"), font: font-secondary)[
    ${dateRange},
    #linebreak()
    ${username}
  ]
]

#v(-116pt)

// Main stat: Monthly scrobbles
#text(size: 108pt, weight: "bold")[
  ${monthlyScrobbles} 
  #h(-20pt) 
  #text(size: 42pt, weight: "regular", fill: rgb("${colors.textMuted}"), font: font-secondary)[scrobbles]
]

#v(-80pt)

#text(size: 42pt, fill: rgb("${colors.secondary}"))[
  ${listeningTime}${listeningTimeEstimated ? ` #text(size: 18pt, fill: rgb("${colors.textMuted}"), font: font-secondary)[estimated]` : ''}
]

#v(20pt)

// Statistics: artists, albums, tracks count
${REPORT_OVERRIDES.enableStatistics ? `
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  align: (left + horizon, left + horizon, left + horizon),

  [
    #text(size: 32pt, weight: "bold", fill: rgb("${colors.secondary}"))[#fa-star(solid: true)]
    #v(0pt)
    #text(size: 32pt, fill: rgb("${colors.secondary}"), font: font-secondary)[${uniqueArtists} artists]
  ],

  [
    #text(size: 32pt, weight: "bold", fill: rgb("${colors.secondary}"))[#fa-compact-disc()]
    #v(0pt)
    #text(size: 32pt, fill: rgb("${colors.secondary}"), font: font-secondary)[${uniqueAlbums} albums]
  ],

  [
    #text(size: 32pt, weight: "bold", fill: rgb("${colors.secondary}"))[#fa-music()]
    #v(0pt)
    #text(size: 32pt, fill: rgb("${colors.secondary}"), font: font-secondary)[${uniqueTracks} tracks]
  ],
)

#v(15pt)
` : ''}

#line(length: 100%, stroke: 1pt + rgb("${colors.secondary}"))

#v(15pt)

// Top artists mosaic (with max height constraint to 1/4 of page)
${REPORT_OVERRIDES.enableMosaic ? `
#box(width: 100%, height: auto, clip: false)[
  ${artistMosaic}
]

${hasOptionalModules ? '#v(20pt)' : '#v(40pt)'}
` : ''}

// Top items: artist, album, track
${REPORT_OVERRIDES.enableTopItems ? `
#grid(
  columns: (166pt, 1fr, 160pt),
  column-gutter: 24pt,
  row-gutter: ${optionalModulesEnabled ? '24pt' : '28pt'},
  align: (left + horizon, left + horizon, center + horizon),

  // Top artist
  text(size: 28pt, weight: "bold", fill: rgb("${colors.textMuted}"), font: font-secondary)[Top artist],
  [
    #text(size: 36pt, weight: "bold")[${topArtist.name}]
    #v(0pt)
    #text(size: 29pt, fill: rgb("${colors.secondary}"), font: font-secondary)[${topArtist.playcount} scrobbles]
  ],
  ${artistImageElement}

  // Top album
  text(size: 28pt, weight: "bold", fill: rgb("${colors.textMuted}"), font: font-secondary)[Top album],
  [
    #text(size: 36pt, weight: "bold")[${topAlbum.name}]
    #v(0pt)
    #text(size: 29pt, fill: rgb("${colors.secondary}"), font: font-secondary)[${topAlbum.artist} · ${topAlbum.playcount} scrobbles]
  ],
  ${albumImageElement}

  // Top track
  text(size: 28pt, weight: "bold", fill: rgb("${colors.textMuted}"), font: font-secondary)[Top track],
  [
    #text(size: 36pt, weight: "bold")[${topTrack.name}]
    #v(0pt)
    #text(size: 29pt, fill: rgb("${colors.secondary}"), font: font-secondary)[${topTrack.artist} · ${topTrack.playcount} scrobbles]
  ],
  ${trackImageElement}
)

${hasOptionalModules ? '#v(16pt)' : '#v(28pt)'}
` : ''}

// Optional modules: insight cards, hour/weekday strips, genre bars.
${modules.insights}${modules.bars}${modules.genres}

// Top tags (word cloud), hidden when there is no tag data at all. Genre bars
// replace the cloud when both modules are enabled so the page keeps its height.
${REPORT_OVERRIDES.enableWordCloud && !REPORT_OVERRIDES.enableGenreBars && topTags.length > 0 ? `
#text(size: 28pt, weight: "bold", fill: rgb("${colors.textMuted}"), font: font-secondary)[
  Top tags
]

#v(-40pt)

${tagCloud}

#v(1fr)
` : `#v(1fr)`}

// Footer
${footerTextSafe ? `#align(center)[
  #text(size: 20pt, fill: rgb("${colors.textMuted}"), font: font-secondary)[ 
    ${footerTextSafe}
  ]
]` : ''}

`;

  return template;
}

/**
 * Build the --font-path argument for Typst from the bundled fonts directory.
 * Returns an empty string when no bundled fonts are present, in which case
 * Typst simply falls back to system + built-in fonts.
 */
function getTypstFontPathArgs() {
  if (!fs.existsSync(FONTS_DIR)) {
    return '';
  }
  return `--font-path "${FONTS_DIR}"`;
}

/**
 * Compile Typst template to PNG
 */
async function compileTypstToPng(typstFilePath, outputImagePath) {
  try {
    console.log('🔨 Compiling Typst to PNG...');

    // Check if typst CLI is available
    try {
      execSync('typst --version', { stdio: 'pipe' });
    } catch {
      console.error(
        '❌ Error: typst CLI not found. Please install Typst from https://github.com/typst/typst/releases'
      );
      console.error('   or install via your package manager (brew, choco, apt, etc.)');
      process.exit(1);
    }

    const fontPathArgs = getTypstFontPathArgs();
    if (fontPathArgs) {
      console.log(`🔤 Using bundled fonts from ${FONTS_DIR}`);
    }

    // Compile Typst to PNG (export only page 1 for Instagram Story)
    execSync(`typst compile --pages 1 ${fontPathArgs} "${typstFilePath}" "${outputImagePath}"`, {
      stdio: 'inherit',
    });

    console.log(`✅ PNG image generated: ${outputImagePath}`);
  } catch (error) {
    console.error('❌ Error compiling Typst:', error.message);
    throw error;
  }
}

/**
 * Fetch all data from Last.fm API and save to JSON cache
 */
function uniqueUrls(...groups) {
  return [...new Set(groups.flat().filter(Boolean))];
}

// Artwork carried by the listens themselves is the most specific source (the
// release the user actually played), so it goes first in every chain.
function artworkFromListens(listens, keySelector, key) {
  if (!key) return [];
  const counts = new Map();
  for (const listen of listens) {
    if (!listen.artworkUrl || keySelector(listen) !== key) continue;
    counts.set(listen.artworkUrl, (counts.get(listen.artworkUrl) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([url]) => url);
}

async function fetchAndCacheReport(source) {
  console.log('📊 Fetching user info...');
  const userInfo = await source.getUserInfo();
  const monthRange = getDateRange();

  console.log(`📅 Fetching listens for ${monthRange.label}...`);
  const listens = await source.getListens({ from: monthRange.from, to: monthRange.to });

  if (!listens.length) {
    throw new Error('No listens found for the selected period');
  }

  // The mosaic draws at most 10 artists, but the word cloud benefits from a
  // wider pool: more artists means more than one genre reaches the cloud.
  const listeningData = aggregateListeningData(listens, { topArtistsLimit: 24 });
  const topArtist = listeningData.topArtists[0];

  if (!topArtist || !listeningData.topAlbum || !listeningData.topTrack) {
    throw new Error('No top listening data available for the previous month');
  }

  const topTags = await source.getTopTags(listeningData.topArtists);

  console.log('🖼️  Downloading images...');
  // Artwork is optional: a provider that cannot answer must not fail the render.
  const safeArtwork = (promise) => promise.catch(() => []);

  const [artistArtwork, albumArtwork, trackArtwork, topTrackArtistArtwork, topTrackAlbumArtwork] =
    await Promise.all([
      safeArtwork(source.getArtistArtwork({ name: topArtist.name, artistMbid: topArtist.artistMbids?.[0] })),
      safeArtwork(
        source.getAlbumArtwork({
          artist: listeningData.topAlbum.artist,
          name: listeningData.topAlbum.name,
          albumMbid: listeningData.topAlbum.albumMbid,
        })
      ),
      safeArtwork(
        source.getTrackArtwork({
          artist: listeningData.topTrack.artist,
          name: listeningData.topTrack.name,
        })
      ),
      safeArtwork(source.getArtistArtwork({ name: listeningData.topTrack.artist })),
      listeningData.topTrackAlbumName
        ? safeArtwork(
            source.getAlbumArtwork({
              artist: listeningData.topTrack.artist,
              name: listeningData.topTrackAlbumName,
            })
          )
        : [],
    ]);

  const artistImagePath = await downloadImage(
    uniqueUrls(
      artworkFromListens(listens, (listen) => listen.artistKey, topArtist.key),
      artistArtwork,
      albumArtwork,
      trackArtwork
    ),
    'artist'
  );

  const albumImagePath = await downloadImage(
    uniqueUrls(
      artworkFromListens(listens, (listen) => listen.albumKey, listeningData.topAlbum.key),
      albumArtwork,
      artistArtwork,
      trackArtwork
    ),
    'album'
  );

  const trackImagePath = await downloadImage(
    uniqueUrls(
      artworkFromListens(listens, (listen) => listen.trackKey, listeningData.topTrack.key),
      trackArtwork,
      topTrackAlbumArtwork,
      topTrackArtistArtwork,
      artistArtwork
    ),
    'track'
  );

  const mosaicArtists = listeningData.topArtists.slice(
    0,
    Math.min(REPORT_OVERRIDES.mosaicArtistCount || 8, 10)
  );
  const topArtistsImages = await Promise.all(
    mosaicArtists.map(async (artist) => {
      const providerArtwork = await safeArtwork(
        source.getArtistArtwork({ name: artist.name, artistMbid: artist.artistMbids?.[0] })
      );
      const imagePath = await downloadImage(
        uniqueUrls(
          artworkFromListens(listens, (listen) => listen.artistKey, artist.key),
          providerArtwork
        ),
        `artist-mosaic-${artist.rank - 1}`
      );
      return { artist: artist.name, playcount: artist.playcount, imagePath };
    })
  );

  const jsonReport = {
    generatedAt: new Date().toISOString(),
    source: source.id,
    monthRange: monthRange,
    userInfo: userInfo,
    listens: listens,
    listeningData: listeningData,
    topTags: topTags,
    topArtistsImages: topArtistsImages,
    // Time-shaped aggregates for the optional modules; /stats reuses them.
    rhythm: buildRhythm(listens),
    images: {
      artistImagePath: artistImagePath,
      albumImagePath: albumImagePath,
      trackImagePath: trackImagePath,
    },
  };

  writeJsonReport(GENERATED_JSON_FILE, jsonReport);
  console.log(`✅ JSON report saved: ${GENERATED_JSON_FILE}`);

  return jsonReport;
}

/**
 * Build template data from a cached (or freshly fetched) JSON report
 */
export function buildTemplateData(jsonReport) {
  const { userInfo, listeningData, topTags, topArtistsImages, images, monthRange, listens } = jsonReport;
  const topArtist = listeningData.topArtists[0];

  // Listening time: measured durations where the provider has them, one
  // `UNKNOWN_TRACK_MINUTES` charge for every listen without one.
  const listeningSummary = summarizeListeningTime(listens);
  const listeningTime = formatListeningTime(listeningSummary.totalMs, REPORT_OVERRIDES.timeUnits);

  // Optional modules: aggregates come from the cached report when present, so a
  // cached month renders with the same numbers as /stats.
  const rhythm = jsonReport.rhythm || buildRhythm(listens);
  const concentration = topArtistConcentration(
    listeningData.topArtists,
    listeningData.monthlyScrobbles,
    5
  );
  const dayFormatter = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' });
  const dayLabel = (key) => {
    if (!key) return '';
    const [year, month, day] = key.split('-').map(Number);
    return dayFormatter.format(new Date(year, month - 1, day));
  };
  const rhythmView = {
    ...rhythm,
    busiest: rhythm.busiestDays?.busiest
      ? { label: dayLabel(rhythm.busiestDays.busiest.date), plays: rhythm.busiestDays.busiest.plays }
      : null,
    quietest: rhythm.busiestDays?.quietest
      ? { label: dayLabel(rhythm.busiestDays.quietest.date), plays: rhythm.busiestDays.quietest.plays }
      : null,
    streak: {
      ...rhythm.streak,
      fromLabel: dayLabel(rhythm.streak?.from),
      toLabel: dayLabel(rhythm.streak?.to),
    },
    concentration,
  };
  // The display name replaces the Last.fm username in the header. It is escaped
  // because it comes from the user and is inserted into Typst markup.
  const displayName = REPORT_OVERRIDES.displayName
    ? escapeTypstMarkup(REPORT_OVERRIDES.displayName.trim())
    : '';

  return {
    username: displayName || userInfo.username,
    monthlyScrobbles: listeningData.monthlyScrobbles,
    uniqueTracks: listeningData.uniqueTracks,
    uniqueArtists: listeningData.uniqueArtists,
    uniqueAlbums: listeningData.uniqueAlbums,
    topArtist: topArtist,
    topAlbum: listeningData.topAlbum,
    topTrack: listeningData.topTrack,
    topTags: topTags,
    topArtistsImages: topArtistsImages,
    dateRange: monthRange.label,
    artistImagePath: images.artistImagePath,
    albumImagePath: images.albumImagePath,
    trackImagePath: images.trackImagePath,
    footerText: REPORT_OVERRIDES.footerText || null,
    listeningTime,
    listeningTimeEstimated: listeningSummary.estimated,
    rhythm: rhythmView,
  };
}

/**
 * Yearly wrapped deck: seven 1080x1920 slides rendered from one year of listens.
 * The monthly report keeps its own template; this one only draws year figures.
 */
function resolveWrappedYear() {
  const configured = Number.parseInt(process.env.REPORT_YEAR || '', 10);
  const now = new Date();
  if (Number.isInteger(configured) && configured >= 2005 && configured <= now.getFullYear()) {
    return configured;
  }
  // Default: the previous full calendar year, like the monthly default.
  return now.getFullYear() - 1;
}

function wrappedOutputDir(year) {
  return path.join(GENERATED_DIR, 'wrapped', String(year));
}

function formatNumber(value) {
  return new Intl.NumberFormat('en-GB').format(Number(value) || 0);
}

function formatListeningMs(totalMs) {
  return formatListeningTime(totalMs, REPORT_OVERRIDES.timeUnits);
}

function loadCachedWrapped(dir, sourceId) {
  const file = path.join(dir, 'report.json');
  let cached;
  try {
    cached = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
  return cached && cached.source === sourceId ? cached : null;
}

async function fetchYearData(source, year) {
  const range = yearRange(year);
  console.log(`📅 Fetching listens for ${year}...`);
  const listens = await source.getListens({
    from: Math.floor(range.fromMs / 1000),
    to: Math.floor(range.toMs / 1000),
  });

  if (!listens.length) {
    throw new Error(`No listens found for ${year}`);
  }

  const listeningData = aggregateListeningData(listens, {
    topArtistsLimit: 10,
    topAlbumsLimit: 10,
    topTracksLimit: 10,
  });
  const topTags = await source.getTopTags(listeningData.topArtists);

  const safeArtwork = (promise) => promise.catch(() => []);
  const topArtist = listeningData.topArtists[0];
  const topArtistsImages = await Promise.all(
    listeningData.topArtists.slice(0, 8).map(async (artist, index) => {
      const providerArtwork = await safeArtwork(
        source.getArtistArtwork({ name: artist.name, artistMbid: artist.artistMbids?.[0] })
      );
      const imagePath = await downloadImage(
        uniqueUrls(
          artworkFromListens(listens, (listen) => listen.artistKey, artist.key),
          providerArtwork
        ),
        `artist-mosaic-${index}`
      );
      return { artist: artist.name, playcount: artist.playcount, imagePath };
    })
  );

  const artistImagePath = topArtist
    ? topArtistsImages.find((entry) => entry.artist === topArtist.name)?.imagePath || null
    : null;

  const totalMs = listens.reduce((sum, listen) => sum + (Number(listen.durationMs) || 0), 0);

  return {
    generatedAt: new Date().toISOString(),
    source: source.id,
    year,
    range,
    userInfo: await source.getUserInfo(),
    listens,
    listeningData,
    topTags,
    topArtistsImages,
    images: { artistImagePath },
    totalListenMs: totalMs,
  };
}

function wrappedRows(items, { withArtist = false } = {}) {
  return items
    .map((item) => {
      const name = JSON.stringify(item.name || '');
      const meta = withArtist && item.artist
        ? JSON.stringify(`${item.artist} · ${formatNumber(item.playcount)}`)
        : JSON.stringify(formatNumber(item.playcount));
      return `#rank-row("${item.rank}.", ${name}, ${meta})`;
    })
    .join('\n');
}

function generateWrappedTemplate(data) {
  console.log('🎨 Generating the yearly wrapped deck...');

  const { summary, userInfo, topArtistsImages, images, totalListenMs } = data;
  const { typography } = config;
  const primaryFontValue = REPORT_OVERRIDES.font || typography.font;
  const secondaryFontValue =
    REPORT_OVERRIDES.fontSecondary || typography.fontSecondary || primaryFontValue;
  const fontSpec = resolveTypstFontSpec(primaryFontValue, typography.monoFont);
  const secondarySpec = resolveTypstFontSpec(secondaryFontValue, typography.monoFont);

  const bgColorHex = REPORT_OVERRIDES.bg || config.colors.background || '#0f0f0f';
  const textColor = getTextColor(bgColorHex, REPORT_OVERRIDES.textColorMode);
  const accentColorHex = REPORT_OVERRIDES.accent || config.colors.secondary || '#e8d5a3';
  const displayName = REPORT_OVERRIDES.displayName
    ? escapeTypstMarkup(REPORT_OVERRIDES.displayName.trim())
    : escapeTypstMarkup(userInfo?.username || '');

  const monthMax = Math.max(1, ...summary.months.map((month) => month.count));
  const monthBars = summary.months
    .map((month) => {
      const height = 24 + Math.round((month.count / monthMax) * 220);
      return `box(width: 46pt, height: ${height}pt, fill: ${month.count ? `rgb("${accentColorHex}")` : 'rgb("#2a2a2a")'}, radius: 6pt),`;
    })
    .join('\n');

  const monthLabels = summary.months
    .map((month) => `[#text(size: 16pt, fill: ${month.month === summary.busiestMonth?.month ? `rgb("${accentColorHex}")` : 'rgb("#8a8a8a")'})[${month.short}]],`)
    .join('\n');

  const artistCovers = topArtistsImages
    .filter((entry) => entry.imagePath)
    .slice(0, 4)
    .map((entry) => `image("${entry.imagePath}", width: 180pt, height: 180pt, fit: "cover"),`)
    .join('\n');

  const streakRange =
    summary.streak?.days > 0
      ? `${summary.streak.from} → ${summary.streak.to}`
      : 'no streak';

  return `#import "@preview/fontawesome:0.6.0": *

#set page(
  width: 1080pt,
  height: 1920pt,
  margin: 90pt,
  fill: rgb("${bgColorHex}"),
)
#set text(font: ${fontSpec}, size: 28pt, fill: rgb("${textColor}"))
#set par(leading: 0.7em)

#let accent = rgb("${accentColorHex}")
#let muted = rgb("#8a8a8a")
#let secondary = ${secondarySpec}

#let kicker(body) = {
  set text(size: 18pt, fill: muted, tracking: 2pt)
  body
}
#let slide-title(body) = {
  set text(size: 54pt, weight: "bold")
  body
}
#let stat(value, label) = [
  #text(size: 64pt, weight: "bold")[#value]
  #linebreak()
  #text(size: 20pt, fill: muted)[#label]
]
#let rank-row(rank, name, meta) = {
  grid(
    columns: (1fr, auto),
    column-gutter: 18pt,
    align: horizon,
    [#text(size: 22pt, fill: muted)[#rank] #text(size: 30pt)[#name]],
    [#text(size: 24pt, fill: accent)[#meta]],
  )
  v(16pt)
}

// 1. Overview
#kicker[Story.report · Yearly wrapped]
#v(28pt)
#text(size: 170pt, weight: "bold")[${summary.year}]
#v(4pt)
#text(size: 38pt, fill: rgb("${textColor}"))[${displayName}]
#v(150pt)
#text(size: 54pt, fill: accent)[${formatNumber(summary.plays)} plays]
#v(12pt)
#text(size: 34pt)[${formatListeningMs(totalListenMs)} of listening]
#v(120pt)
#grid(
  columns: (1fr, 1fr, 1fr),
  gutter: 24pt,
  stat("${formatNumber(summary.uniqueArtists)}", "artists"),
  stat("${formatNumber(summary.uniqueAlbums)}", "albums"),
  stat("${formatNumber(summary.uniqueTracks)}", "tracks"),
)
#v(1fr)
#text(size: 20pt, fill: muted)[Generated by Story.report]

#pagebreak()

// 2. Top artists
#kicker[Top artists]
#v(10pt)
#slide-title[Your year in voices]
#v(60pt)
${wrappedRows(summary.topArtists)}
#if ${artistCovers ? 'true' : 'false'} [
  #v(40pt)
  #grid(columns: (1fr, 1fr, 1fr, 1fr), gutter: 12pt, ${artistCovers})
]
#v(1fr)
#text(size: 20pt, fill: muted)[Top ${Math.min(10, summary.topArtists.length)} of ${formatNumber(summary.uniqueArtists)} artists]

#pagebreak()

// 3. Top albums
#kicker[Top albums]
#v(10pt)
#slide-title[The records on repeat]
#v(60pt)
${wrappedRows(summary.topAlbums, { withArtist: true })}
#v(1fr)
#text(size: 20pt, fill: muted)[Top ${Math.min(10, summary.topAlbums.length)} of ${formatNumber(summary.uniqueAlbums)} albums]

#pagebreak()

// 4. Top tracks
#kicker[Top tracks]
#v(10pt)
#slide-title[Songs you wore out]
#v(60pt)
${wrappedRows(summary.topTracks, { withArtist: true })}
#v(1fr)
#text(size: 20pt, fill: muted)[Top ${Math.min(10, summary.topTracks.length)} of ${formatNumber(summary.uniqueTracks)} tracks]

#pagebreak()

// 5. Genres
#kicker[Genres]
#v(10pt)
#slide-title[What the year sounded like]
#v(60pt)
${summary.topTags.slice(0, 10).map((tag) => `#rank-row("", ${JSON.stringify(tag.name)}, ${JSON.stringify(formatNumber(tag.count))})`).join('\n')}
#v(1fr)
#text(size: 20pt, fill: muted)[Weighted by the playcount of the artists they describe]

#pagebreak()

// 6. Rhythm
#kicker[Rhythm]
#v(10pt)
#slide-title[When you listened]
#v(60pt)
#text(size: 30pt)[Busiest month: #text(fill: accent)[${summary.busiestMonth ? `${summary.busiestMonth.label} · ${formatNumber(summary.busiestMonth.count)} plays` : '—'}]]
#v(18pt)
#text(size: 30pt)[Longest streak: #text(fill: accent)[${summary.streak.days} ${summary.streak.days === 1 ? 'day' : 'days'}]] #text(size: 22pt, fill: muted)[${streakRange}]
#v(18pt)
#text(size: 30pt)[Favourite weekday: #text(fill: accent)[${summary.weekday.label}]]
#v(18pt)
#text(size: 30pt)[Peak hour: #text(fill: accent)[${String(summary.hour.hour).padStart(2, '0')}:00]]
#v(90pt)
#grid(
  columns: (auto,) * 12,
  column-gutter: 10pt,
  align: bottom,
  ${monthBars}
)
#v(8pt)
#grid(
  columns: (auto,) * 12,
  column-gutter: 10pt,
  ${monthLabels}
)

#pagebreak()

// 7. Closing
#kicker[Until next year]
#v(40pt)
#slide-title[${summary.topArtists[0] ? escapeTypstMarkup(summary.topArtists[0].name) : 'That was the year'}]
#v(16pt)
#text(size: 32pt, fill: muted)[was your top artist with ${summary.topArtists[0] ? formatNumber(summary.topArtists[0].playcount) : '0'} plays]
#v(160pt)
#text(size: 44pt)[${formatNumber(summary.plays)} plays · ${formatListeningMs(totalListenMs)} · ${formatNumber(summary.uniqueArtists)} artists]
#v(220pt)
#text(size: 26pt, fill: accent)[Make ${summary.year + 1} count too.]
#v(1fr)
#text(size: 20pt, fill: muted)[Generated by Story.report]
`;
}

function compileWrappedDeck(typstFilePath, dir, slideCount) {
  const fontPathArgs = getTypstFontPathArgs();
  try {
    execSync('typst --version', { stdio: 'pipe' });
  } catch {
    console.error('❌ Error: typst CLI not found. Please install Typst first.');
    process.exit(1);
  }

  const pdfPath = path.join(dir, 'report.pdf');
  console.log('🔨 Compiling the wrapped PDF...');
  execSync(`typst compile ${fontPathArgs} "${typstFilePath}" "${pdfPath}"`, { stdio: 'inherit' });

  for (let page = 1; page <= slideCount; page += 1) {
    const imagePath = path.join(dir, `slide-${page}.png`);
    execSync(
      `typst compile --pages ${page} ${fontPathArgs} "${typstFilePath}" "${imagePath}"`,
      { stdio: 'inherit' }
    );
  }

  console.log(`✅ PDF and ${slideCount} slides written to ${dir}`);
}

async function runWrapped() {
  const year = resolveWrappedYear();
  const sourceId = resolveSourceName(process.env.REPORT_SOURCE);
  const source = createSource(sourceId, {
    ...resolveCredentials(sourceId),
    cacheDir: process.env.REPORT_CACHE_DIR || path.join(process.cwd(), '.cache'),
  });

  const dir = wrappedOutputDir(year);
  fs.mkdirSync(dir, { recursive: true });
  // downloadImage writes into GENERATED_ASSETS_DIR; point it at this deck's dir
  // so the Typst file can reference "assets/..." next to itself.
  GENERATED_ASSETS_DIR = path.join(dir, 'assets');
  fs.mkdirSync(GENERATED_ASSETS_DIR, { recursive: true });

  let data = FORCE_FETCH ? null : loadCachedWrapped(dir, source.id);
  if (data) {
    console.log(`✅ Using cached wrapped report for ${year} — skipping API calls.\n`);
  } else {
    data = await fetchYearData(source, year);
    data.summary = buildWrapped({
      year,
      listens: data.listens,
      aggregate: data.listeningData,
      topTags: data.topTags,
      generatedAt: data.generatedAt,
    });
    // The full year of listens is only needed while rendering; persisting it
    // would add tens of megabytes to the cache for no benefit.
    const { listens, ...persisted } = data;
    void listens;
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(persisted, null, 2));
    console.log(`✅ Wrapped JSON saved: ${path.join(dir, 'report.json')}`);
  }

  const summary = data.summary || buildWrapped({
    year,
    listens: data.listens,
    aggregate: data.listeningData,
    topTags: data.topTags,
    generatedAt: data.generatedAt,
  });

  const typstTemplate = generateWrappedTemplate({ ...data, summary });
  const typstFilePath = path.join(dir, 'wrapped.typ');
  fs.writeFileSync(typstFilePath, typstTemplate);

  const slideCount = 7;
  compileWrappedDeck(typstFilePath, dir, slideCount);
}

/**
 * Main function
 */
async function main() {
  try {
    console.log('\n🚀 Starting Story.report Generator...\n');

    // REPORT_PERIOD=year renders the yearly wrapped deck instead of the story.
    if (String(process.env.REPORT_PERIOD || '').toLowerCase() === 'year') {
      ensureGeneratedDirectories();
      await runWrapped();
      return;
    }

    ensureGeneratedDirectories();

    const sourceId = resolveSourceName(process.env.REPORT_SOURCE);
    const source = createSource(sourceId, {
      ...resolveCredentials(sourceId),
      cacheDir: process.env.REPORT_CACHE_DIR || path.join(process.cwd(), '.cache'),
    });
    console.log(`🔌 Data source: ${source.id}\n`);

    let jsonReport;

    if (FORCE_FETCH) {
      console.log('⚡ --force flag detected: fetching fresh data...\n');
      jsonReport = await fetchAndCacheReport(source);
    } else {
      const cached = loadCachedReport();
      if (cached && cached.source !== source.id) {
        // A cached report from another provider would show the wrong numbers.
        console.log(`ℹ️  Cached report was built from ${cached.source || 'an older version'} — fetching from ${source.id}...\n`);
        jsonReport = await fetchAndCacheReport(source);
      } else if (cached) {
        jsonReport = cached;
        console.log('✅ Using cached report.json — skipping API calls.\n');
        console.log('   (Run with --force to fetch fresh data)\n');
      } else {
        console.log('ℹ️  No cached report found — fetching from the data source...\n');
        jsonReport = await fetchAndCacheReport(source);
      }
    }

    const templateData = buildTemplateData(jsonReport);

    console.log('\n📊 Data Summary:');
    console.log(`   Username: ${templateData.username}`);
    console.log(`   Monthly Scrobbles: ${templateData.monthlyScrobbles}`);
    console.log(`   Unique Artists: ${templateData.uniqueArtists}`);
    console.log(`   Unique Albums: ${templateData.uniqueAlbums}`);
    console.log(`   Unique Tracks: ${templateData.uniqueTracks}`);
    console.log(`   Top Artist: ${templateData.topArtist.name} (${templateData.topArtist.playcount})`);
    console.log(`   Top Album: ${templateData.topAlbum.name} (${templateData.topAlbum.playcount})`);
    console.log(`   Top Track: ${templateData.topTrack.name} (${templateData.topTrack.playcount})`);
    console.log(`   Top Tags: ${templateData.topTags.map((t) => t.name).join(', ')}\n`);

    // Apply environment overrides (from UI) into config
    if (REPORT_OVERRIDES.font) config.typography.font = REPORT_OVERRIDES.font;
    if (REPORT_OVERRIDES.bg) config.colors.background = REPORT_OVERRIDES.bg;
    if (REPORT_OVERRIDES.accent) {
      // Ensure accent shows up in template - set both primary and secondary
      config.colors.primary = REPORT_OVERRIDES.accent;
      config.colors.secondary = REPORT_OVERRIDES.accent;
    }

    // Generate Typst template
    const typstTemplate = generateTypstTemplate(templateData);

    // Save Typst template to file
    const typstFilePath = path.join(GENERATED_DIR, 'report.typ');
    fs.writeFileSync(typstFilePath, typstTemplate);
    console.log(`✅ Typst template saved: ${typstFilePath}`);

    // Compile to PNG
    const outputImagePath = path.join(GENERATED_DIR, 'report.png');
    await compileTypstToPng(typstFilePath, outputImagePath);

    console.log('\n✨ Done! Your Story.report is ready!');
    console.log(`📸 Image saved at: ${outputImagePath}\n`);
  } catch (error) {
    console.error('\n❌ Fatal error:', error.message);
    if (error.code === 'missing_credentials') {
      console.error(
        '   Set LISTENBRAINZ_USERNAME (default source) or REPORT_SOURCE=lastfm with LASTFM_API_KEY and LASTFM_USERNAME.'
      );
    }
    process.exit(1);
  }
}

// Run the application when executed directly; the exports above stay importable
// for tests and for rendering a cached report without the CLI.
const invokedDirectly =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) main();
