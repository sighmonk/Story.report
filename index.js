import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { config } from './config.js';
import { aggregateListeningData } from './lib/aggregate.js';
import { createSource, resolveSourceName } from './lib/sources/index.js';
import { getBuffer } from './lib/sources/http.js';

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
const GENERATED_ASSETS_DIR = path.join(GENERATED_DIR, 'assets');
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
  mosaicArtistCount: parseInt(process.env.REPORT_MOSAIC_ARTIST_COUNT || '8', 10),  enableMosaic: process.env.REPORT_ENABLE_MOSAIC !== 'false',
  enableStatistics: process.env.REPORT_ENABLE_STATISTICS !== 'false',
  enableTopItems: process.env.REPORT_ENABLE_TOP_ITEMS !== 'false',
  enableWordCloud: process.env.REPORT_ENABLE_WORDCLOUD !== 'false',
  textColorMode: process.env.REPORT_TEXT_COLOR_MODE || 'auto',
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

function getDateRange() {
  // Check for custom date overrides
  const customFrom = REPORT_OVERRIDES.dateFrom;
  const customTo = REPORT_OVERRIDES.dateTo;

  let start, end;

  if (customFrom && customTo) {
    // Parse ISO date format (YYYY-MM-DD) and create Date objects
    start = new Date(`${customFrom}T00:00:00Z`);
    end = new Date(`${customTo}T23:59:59Z`);
  } else {
    // Use previous calendar month (default behavior)
    const now = new Date();
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
  }

  const formatter = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return {
    from: Math.floor(start.getTime() / 1000),
    to: Math.floor(end.getTime() / 1000),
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
 * Format duration (minutes to days/hours with full words)
 */
function formatDuration(minutes) {
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const mins = minutes % 60;

  const parts = [];
  if (days > 0) {
    parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  }
  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  }
  if (mins > 0 && days === 0) {
    parts.push(`${mins} ${mins === 1 ? 'minute' : 'minutes'}`);
  }

  return parts.join(', ') || '0 minutes';
}

/**
 * Generate a word-cloud using primaviz
 * Expects tagsWithCounts: Array<{ name: string, count: number }>
 * accentColor: hex color string (e.g., '#e8d5a3')
 * bgColor: hex background color string (e.g., '#0f0f0f')
 */
function generateTagCloud(tagsWithCounts, maxTags = 20, accentColor = '#e8d5a3', bgColor = '#0f0f0f') {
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
    height: auto,
    width: 100%,
    min-size: 24pt,
    max-size: 72pt,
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

function generateTypstTemplate(data) {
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
  } = data;

  // Estimate listening time (assuming avg 3.5 min per track)
  const listeningMinutes = monthlyScrobbles * 3.5;
  const listeningTime = formatDuration(Math.round(listeningMinutes));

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

  // Build image elements - use relative paths directly
  let artistImageElement = '';
  if (artistImagePath) {
    artistImageElement = `image("${artistImagePath}", width: 144pt),`;
  }

  let albumImageElement = '';
  if (albumImagePath) {
    albumImageElement = `image("${albumImagePath}", width: 144pt),`;
  }

  let trackImageElement = '';
  if (trackImagePath) {
    trackImageElement = `image("${trackImagePath}", width: 144pt),`;
  }

  // avatar support removed

  // Generate tag cloud (primaviz) with accent color
  const accentColorHex = REPORT_OVERRIDES.accent || config.colors.secondary || '#e8d5a3';
  const tagCloud = generateTagCloud(topTags, 20, accentColorHex, bgColorHex);

  // Generate artist mosaic (only if enabled)
  let artistMosaic = '';
  if (REPORT_OVERRIDES.enableMosaic) {
    const mosaicCount = REPORT_OVERRIDES.mosaicArtistCount || 8;
    artistMosaic = generateArtistMosaic(topArtistsImages, mosaicCount, colors);
  }

  // Process footer text - preserve empty/null values
  let footerTextSafe = null;
  if (footerText && typeof footerText === 'string' && footerText.trim()) {
    footerTextSafe = footerText.replace(/"/g, '\\"');
  }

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
  ${listeningTime}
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

#v(40pt)
` : ''}

// Top items: artist, album, track
${REPORT_OVERRIDES.enableTopItems ? `
#grid(
  columns: (166pt, 1fr, 160pt),
  column-gutter: 24pt,
  row-gutter: 28pt,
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

#v(28pt)
` : ''}

// Top tags (word cloud), hidden when there is no tag data at all.
${REPORT_OVERRIDES.enableWordCloud && topTags.length > 0 ? `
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
function buildTemplateData(jsonReport) {
  const { userInfo, listeningData, topTags, topArtistsImages, images, monthRange } = jsonReport;
  const topArtist = listeningData.topArtists[0];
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
  };
}

/**
 * Main function
 */
async function main() {
  try {
    console.log('\n🚀 Starting Story.report Generator...\n');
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

// Run the application
main();