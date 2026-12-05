/**
 * Monthly story body shared by the monthly report and the yearly wrapped deck.
 *
 * The monthly report wraps this body in its own preamble (page size, fonts,
 * imports). The wrapped deck embeds the same body on its monthly-style slide, so
 * the yearly summary is the default monthly layout with a year of data. Keeping
 * one builder means the two can never drift apart.
 */

import { escapeTypstMarkup } from './typst-text.js';

// A missing artist image draws a coloured tile. It needs a real height: a
// percentage resolves against the page and turns the mosaic into a page-filling
// block, which used to spill every source without artwork onto extra pages.
const PLACEHOLDER_HEIGHT = '190pt';

/**
 * Typst for the top-artist mosaic, exactly as the monthly report draws it.
 *
 * @param {Array<{imagePath?: string|null}>} topArtistsImages
 * @param {number} mosaicCount
 * @param {{ secondaryColorHex: string }} style
 */
export function generateArtistMosaic(topArtistsImages, mosaicCount, { secondaryColorHex }) {
  if (!topArtistsImages || topArtistsImages.length === 0) {
    return '';
  }

  const artists = topArtistsImages.slice(0, mosaicCount);
  if (artists.length === 0) {
    return '';
  }

  const cols = 4;
  // A four-artist mosaic is exactly one row; every other count keeps the
  // two-row grid (5 has its own one-big-four-small layout below).
  const rows = mosaicCount === 4 ? 1 : 2;
  const columnDef = Array(cols).fill('1fr').join(', ');

  let mosaicElements = '';

  if (mosaicCount === 5) {
    const bigArtist = artists[0];
    const bigArtistElement =
      bigArtist && bigArtist.imagePath
        ? `[#box(
    width: 100%,
    height: auto,
    clip: false,
  )[ #image("${bigArtist.imagePath}", width: 100%, height: auto, fit: "contain") ]]`
        : `[#box(width: 100%, height: ${PLACEHOLDER_HEIGHT}, fill: rgb("${secondaryColorHex}"), stroke: 1pt + rgb("${secondaryColorHex}"))]`;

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
    [#box(width: 100%, height: ${PLACEHOLDER_HEIGHT}, fill: rgb("${secondaryColorHex}"), stroke: 1pt + rgb("${secondaryColorHex}"))],`;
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
  }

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
  [#box(width: 100%, height: ${PLACEHOLDER_HEIGHT}, fill: rgb("${secondaryColorHex}"), stroke: 1pt + rgb("${secondaryColorHex}"))],`;
    }
  }

  const totalCells = cols * rows;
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

/**
 * Body markup for the monthly story. Returns content only: the caller supplies
 * the preamble (`#set page`, `#set text`, imports and `font-secondary`).
 *
 * @param {{
 *   username: string,
 *   dateRange: string,
 *   plays: number|string,
 *   unitLabel: string,
 *   listeningTime: string,
 *   uniqueArtists: number|string,
 *   uniqueAlbums: number|string,
 *   uniqueTracks: number|string,
 *   topArtist: {name: string, playcount: number|string},
 *   topAlbum: {name: string, artist: string, playcount: number|string},
 *   topTrack: {name: string, artist: string, playcount: number|string},
 *   artistImagePath?: string|null,
 *   albumImagePath?: string|null,
 *   trackImagePath?: string|null,
 *   artistMosaic?: string,
 *   tagCloud?: string,
 *   modules?: { insights?: string, bars?: string, genres?: string },
 *   footerText?: string|null,
 *   flags: {
 *     statistics?: boolean,
 *     mosaic?: boolean,
 *     topItems?: boolean,
 *     wordCloud?: boolean,
 *     genreBars?: boolean,
 *     optionalModules?: boolean,
 *   },
 * }} data
 * @param {{
 *   textMutedHex: string,
 *   secondaryHex: string,
 *   fontSecondaryVar: string,
 *   topItemImageWidth: number,
 * }} style
 */
export function buildMonthlyStoryBody(data, style) {
  const {
    username = '',
    dateRange = '',
    plays = 0,
    unitLabel = 'scrobbles',
    listeningTime = '',
    uniqueArtists = 0,
    uniqueAlbums = 0,
    uniqueTracks = 0,
    topArtist = { name: '', playcount: 0 },
    topAlbum = { name: '', artist: '', playcount: 0 },
    topTrack = { name: '', artist: '', playcount: 0 },
    artistImagePath = null,
    albumImagePath = null,
    trackImagePath = null,
    artistMosaic = '',
    tagCloud = '',
    modules = {},
    footerText = null,
    flags = {},
  } = data || {};
  const { textMutedHex, secondaryHex, fontSecondaryVar, topItemImageWidth } = style;

  // Everything user- or provider-supplied is escaped once, here: inside a Typst
  // content block `#` starts a code expression, so a footer of `#read(...)` or an
  // artist named `#import "@preview/..."` would run at compile time. Callers must
  // pass raw values, never pre-escaped ones.
  const usernameMarkup = escapeTypstMarkup(username);
  const footerMarkup = footerText ? escapeTypstMarkup(footerText) : '';
  const topArtistName = escapeTypstMarkup(topArtist.name);
  const topAlbumName = escapeTypstMarkup(topAlbum.name);
  const topAlbumArtist = escapeTypstMarkup(topAlbum.artist);
  const topTrackName = escapeTypstMarkup(topTrack.name);
  const topTrackArtist = escapeTypstMarkup(topTrack.artist);

  const optionalModulesEnabled = Boolean(flags.optionalModules);
  const modulesPresent = Boolean(modules.insights || modules.bars || modules.genres);
  const showWordCloud = flags.wordCloud !== false && !flags.genreBars && Boolean(tagCloud);

  const imageElement = (imagePath) =>
    imagePath ? `image("${imagePath}", width: ${topItemImageWidth}pt),` : '[],';

  // A module (its label and its chart) has to move to the next page as a whole:
  // Typst breaks between blocks, so an unbreakable block never leaves the "Top
  // genres" label on one page and its bars on the next. `above`/`below` keep the
  // explicit spacing in the markup and add none of the block's own.
  const keepTogether = (markup) =>
    markup ? `#block(breakable: false, above: 0pt, below: 0pt)[\n${markup}\n]` : '';

  return `// Header: Username and date range
#align(right)[
  #text(size: 32pt, fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[
    ${dateRange},
    #linebreak()
    ${usernameMarkup}
  ]
]

#v(-116pt)

// Main stat: Monthly scrobbles
#text(size: 108pt, weight: "bold")[
  ${plays} 
  #h(-20pt) 
  #text(size: 42pt, weight: "regular", fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[${unitLabel}]
]

#v(-80pt)

#text(size: 42pt, fill: rgb("${secondaryHex}"))[
  ${listeningTime}
]

#v(20pt)

// Statistics: artists, albums, tracks count
${flags.statistics ? `
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  align: (left + horizon, left + horizon, left + horizon),

  [
    #text(size: 32pt, weight: "bold", fill: rgb("${secondaryHex}"))[#fa-star(solid: true)]
    #v(0pt)
    #text(size: 32pt, fill: rgb("${secondaryHex}"), font: ${fontSecondaryVar})[${uniqueArtists} artists]
  ],

  [
    #text(size: 32pt, weight: "bold", fill: rgb("${secondaryHex}"))[#fa-compact-disc()]
    #v(0pt)
    #text(size: 32pt, fill: rgb("${secondaryHex}"), font: ${fontSecondaryVar})[${uniqueAlbums} albums]
  ],

  [
    #text(size: 32pt, weight: "bold", fill: rgb("${secondaryHex}"))[#fa-music()]
    #v(0pt)
    #text(size: 32pt, fill: rgb("${secondaryHex}"), font: ${fontSecondaryVar})[${uniqueTracks} tracks]
  ],
)

#v(15pt)
` : ''}

#line(length: 100%, stroke: 1pt + rgb("${secondaryHex}"))

#v(15pt)

// Top artists mosaic (with max height constraint to 1/4 of page)
${flags.mosaic ? `
#box(width: 100%, height: auto, clip: false)[
  ${artistMosaic}
]

${modulesPresent ? '#v(20pt)' : '#v(40pt)'}
` : ''}

// Top items: artist, album, track
${flags.topItems ? `
#grid(
  columns: (166pt, 1fr, 160pt),
  column-gutter: 24pt,
  row-gutter: ${optionalModulesEnabled ? '24pt' : '28pt'},
  align: (left + horizon, left + horizon, center + horizon),

  // Top artist
  text(size: 28pt, weight: "bold", fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[Top artist],
  [
    #text(size: 36pt, weight: "bold")[${topArtistName}]
    #v(0pt)
    #text(size: 29pt, fill: rgb("${secondaryHex}"), font: ${fontSecondaryVar})[${topArtist.playcount} ${unitLabel}]
  ],
  ${imageElement(artistImagePath)}

  // Top album
  text(size: 28pt, weight: "bold", fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[Top album],
  [
    #text(size: 36pt, weight: "bold")[${topAlbumName}]
    #v(0pt)
    #text(size: 29pt, fill: rgb("${secondaryHex}"), font: ${fontSecondaryVar})[${topAlbumArtist} · ${topAlbum.playcount} ${unitLabel}]
  ],
  ${imageElement(albumImagePath)}

  // Top track
  text(size: 28pt, weight: "bold", fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[Top track],
  [
    #text(size: 36pt, weight: "bold")[${topTrackName}]
    #v(0pt)
    #text(size: 29pt, fill: rgb("${secondaryHex}"), font: ${fontSecondaryVar})[${topTrackArtist} · ${topTrack.playcount} ${unitLabel}]
  ],
  ${imageElement(trackImagePath)}
)

${modulesPresent ? '#v(12pt)' : '#v(6pt)'}
` : ''}

// Optional modules: insight cards, hour/weekday strips, genre bars.
${keepTogether(modules.insights || '')}${keepTogether(modules.bars || '')}${keepTogether(modules.genres || '')}

// Top tags (word cloud), hidden when there is no tag data at all. Genre bars
// replace the cloud when both modules are enabled so the page keeps its height.
// The label is a line of its own above the cloud. The negative gap only takes
// back the empty descent/leading half of the label's line box; the cloud
// container starts about 11pt below the bottom of the glyphs, so the descender
// of the "g" stays visible (a larger negative gap used to paint the container
// over it).
${showWordCloud ? `
${keepTogether(`#text(size: 28pt, weight: "bold", fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[
  Top tags
]

#v(-12pt)

${tagCloud}`)}

#v(1fr)
` : `#v(1fr)`}

// Footer
${footerMarkup ? `#align(center)[
  #text(size: 20pt, fill: rgb("${textMutedHex}"), font: ${fontSecondaryVar})[ 
    ${footerMarkup}
  ]
]` : ''}
`;
}
