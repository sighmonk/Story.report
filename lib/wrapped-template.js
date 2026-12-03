/**
 * Yearly wrapped deck template.
 *
 * Pure string builder: no I/O and no globals. `index.js` resolves fonts, colours,
 * the listening-time unit and the tag cloud, then calls this module, so a fixture
 * can render the deck without a network fetch.
 *
 * Every slide is an explicit `#page`, so the monthly-style slide can use the
 * monthly report's own margins while the rest of the deck keeps its wider ones.
 */

import { escapeTypstMarkup } from './typst-text.js';
import { buildMonthlyStoryBody } from './monthly-template.js';

/** @param {number} value */
export function formatDeckNumber(value) {
  return new Intl.NumberFormat('en-GB').format(Number(value) || 0);
}

/** Percent of a total, rounded, as plain text. */
export function sharePercent(part, total) {
  if (!total) return '0%';
  return `${Math.round((Number(part) / Number(total)) * 100)}%`;
}

/**
 * A story-slide label with an ellipsis. Long names must never wrap past their
 * row: each slide has a fixed page, so a label that grows a row would start a
 * new page instead of staying on the card.
 */
export function truncateDeckLabel(value, max = 60) {
  const text = String(value ?? '').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

/**
 * Readable share of a whole, in whole percent, for a waffle chart: each entry
 * gets an integer number of cells and the rounding leftovers go to the entries
 * with the largest remainders, so the cells always add up to the grid.
 *
 * @param {number[]} shares values summed to the whole (play counts)
 * @param {number} cells number of cells in the grid
 */
export function waffleCells(shares, cells = 100) {
  const values = (Array.isArray(shares) ? shares : []).map((value) => Math.max(0, Number(value) || 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total || cells <= 0) return values.map(() => 0);

  const raw = values.map((value) => (value / total) * cells);
  const counts = raw.map((value) => Math.floor(value));
  let left = cells - counts.reduce((sum, value) => sum + value, 0);

  const order = raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);

  for (let i = 0; i < order.length && left > 0; i += 1) {
    counts[order[i].index] += 1;
    left -= 1;
  }

  return counts;
}

// Slide order. The exported count is the single source of truth for the compiler
// check, the fixture render and the slide labels in the web UI.
const SLIDES = [
  'cover',
  'summary',
  'monthly',
  'artists',
  'albums',
  'tracks',
  'discovery',
  'genres',
  'months',
  'clock',
  'records',
  'closing',
];

export const WRAPPED_SLIDE_COUNT = SLIDES.length;

// The monthly story is drawn at 1080x1920 with these margins (config.js); the
// deck reuses them for its monthly-style slide so both look identical.
const MONTHLY_MARGIN = '(top: 60pt, bottom: 60pt, left: 48pt, right: 48pt)';

/**
 * @param {{
 *   summary: object,
 *   userInfo?: object,
 *   topArtistsImages?: Array,
 *   albumCovers?: Array,
 *   trackCovers?: Array,
 *   discovery?: object|null,
 *   totalListenMs?: number,
 * }} data
 * @param {{
 *   fontSpec: string,
 *   secondarySpec: string,
 *   bgColorHex: string,
 *   textColor: string,
 *   accentColorHex: string,
 *   displayName?: string,
 *   formatListening: (ms: number) => string,
 *   renderTagCloud: (tags: Array, options: { height: number|'auto', minSize?: number, maxSize?: number }) => string,
 * }} style
 */
export function buildWrappedTypst(data, style) {
  const {
    summary = {},
    topArtistsImages = [],
    albumCovers = [],
    trackCovers = [],
    discovery = null,
    totalListenMs = 0,
  } = data || {};
  const {
    fontSpec,
    secondarySpec,
    bgColorHex,
    textColor,
    accentColorHex,
    displayName = '',
    formatListening,
    renderTagCloud,
  } = style;

  const year = Number(summary.year) || 0;
  const plays = Number(summary.plays) || 0;
  const listeningMs = Number(summary.listeningMs ?? totalListenMs) || 0;
  const topArtists = Array.isArray(summary.topArtists) ? summary.topArtists : [];
  const topAlbums = Array.isArray(summary.topAlbums) ? summary.topAlbums : [];
  const topTracks = Array.isArray(summary.topTracks) ? summary.topTracks : [];
  const topTags = Array.isArray(summary.topTags) ? summary.topTags : [];
  const months = Array.isArray(summary.months) ? summary.months : [];
  const daily = Array.isArray(summary.daily) ? summary.daily : [];
  const hours = Array.isArray(summary.hours) ? summary.hours : new Array(24).fill(0);
  const weekdays = Array.isArray(summary.weekdays) ? summary.weekdays : new Array(7).fill(0);
  const streak = summary.streak || { days: 0, from: null, to: null };
  const busiestDay = summary.busiestDay || null;
  const busiestWeek = summary.busiestWeek || null;
  const activeDays = Number(summary.activeDays) || 0;
  const averagePerActiveDay = Number(summary.averagePerActiveDay) || 0;
  const concentrationShare = Number(summary.concentration) || 0;

  const listeningText = formatListening(listeningMs);
  const typstString = (value) => JSON.stringify(String(value ?? ''));

  // Old caches may predate the per-item artwork fields; a missing path falls
  // back to a plain tile instead of failing the compile.
  const artistImageBy = new Map(
    (Array.isArray(topArtistsImages) ? topArtistsImages : [])
      .filter((entry) => entry.imagePath)
      .map((entry) => [entry.artist, entry.imagePath])
  );
  const albumCoverBy = new Map(
    (Array.isArray(albumCovers) ? albumCovers : [])
      .filter((cover) => cover.imagePath)
      .map((cover) => [cover.key, cover.imagePath])
  );
  const trackCoverBy = new Map(
    (Array.isArray(trackCovers) ? trackCovers : [])
      .filter((cover) => cover.imagePath)
      .map((cover) => [cover.key, cover.imagePath])
  );
  const pathArg = (imagePath) => (imagePath ? JSON.stringify(imagePath) : 'none');

  const chartTheme = `(
  palette: (accent,),
  text-color: rgb("${textColor}"),
  text-color-light: rgb("#8a8a8a"),
  background: rgb("${bgColorHex}"),
  border-color: rgb("#333333"),
  base-size: 18pt,
  base-gap: 10pt,
)`;
  // primaviz colours bars by position, so a palette with an accent entry at each
  // peak index paints the tallest bars while the rest stay muted.
  const peakTheme = (values) => {
    const numbers = values.map((value) => Number(value) || 0);
    const peak = Math.max(...numbers, 0);
    const palette = numbers.map((value) => (peak > 0 && value === peak ? 'accent' : 'rgb("#333333")'));
    return `(
  palette: (${palette.join(', ')}),
  text-color: rgb("${textColor}"),
  text-color-light: rgb("#8a8a8a"),
  background: rgb("${bgColorHex}"),
  border-color: rgb("#333333"),
  base-size: 18pt,
  base-gap: 10pt,
)`;
  };
  const fadeTheme = (count) => {
    const palette = Array.from({ length: Math.max(1, count) }, (_, index) =>
      index === 0 ? 'accent' : `accent.transparentize(${Math.min(65, 6 + index * 5)}%)`
    );
    return `(
  palette: (${palette.join(', ')}),
  text-color: rgb("${textColor}"),
  text-color-light: rgb("#8a8a8a"),
  background: rgb("${bgColorHex}"),
  border-color: rgb("#333333"),
  base-size: 18pt,
  base-gap: 10pt,
)`;
  };

  const preamble = `#import "@preview/fontawesome:0.6.0": *
#import "@preview/primaviz:0.12.1": word-cloud, bar-chart, horizontal-bar-chart, heatmap, calendar-heatmap

#set page(
  width: 1080pt,
  height: 1920pt,
  margin: 90pt,
  fill: rgb("${bgColorHex}"),
)
#set text(font: ${fontSpec}, size: 30pt, fill: rgb("${textColor}"))
#set par(leading: 0.7em)

#let accent = rgb("${accentColorHex}")
#let muted = rgb("#8a8a8a")
#let faint = rgb("#2a2a2a")
#let font-secondary = ${secondarySpec}

#let kicker(body) = {
  set text(size: 28pt, fill: muted, tracking: 2pt, font: font-secondary)
  body
}
#let slide-title(body) = {
  set text(size: 68pt, weight: "bold")
  body
}
#let title-rule = {
  v(12pt)
  line(length: 26%, stroke: 8pt + accent)
}
#let deck-footer() = {
  v(1fr)
  align(center)[
    #text(size: 26pt, fill: muted, font: font-secondary)[Generated by Story.report]
  ]
}
#let panel(body) = block(
  width: 100%,
  fill: rgb("#1c1c1c"),
  inset: (x: 30pt, y: 26pt),
  radius: 18pt,
  body,
)
#let portrait(path, size) = if path == none {
  rect(width: size, height: size, fill: rgb("#242424"))
} else {
  image(path, width: size, height: size, fit: "cover")
}
#let stat(value, label, size: 76pt) = [
  #text(size: size, weight: "bold")[#value]
  #linebreak()
  #text(size: 30pt, fill: muted, font: font-secondary)[#label]
]
#let album-card(path, size, name, artist) = [
  #portrait(path, size)
  #v(8pt)
  #text(size: 26pt, weight: "bold")[#name]
  #linebreak()
  #text(size: 22pt, fill: muted)[#artist]
]
#let record-card(value, label, sub) = [
  #text(size: 72pt, weight: "bold")[#value]
  #v(2pt)
  #text(size: 30pt, fill: muted, font: font-secondary)[#label]
  #v(2pt)
  #text(size: 26pt, fill: accent, font: font-secondary)[#sub]
]
#let highlight-row(label, name, meta, path) = {
  grid(
    columns: (136pt, 96pt, 1fr),
    column-gutter: 18pt,
    align: horizon,
    [#text(size: 26pt, fill: muted, font: font-secondary)[#label]],
    portrait(path, 96pt),
    [
      #text(size: 36pt, weight: "bold")[#name]
      #linebreak()
      #text(size: 28pt, fill: accent)[#meta]
    ],
  )
}
#let tag-chip(name) = box(
  fill: rgb("#242424"),
  inset: (x: 16pt, y: 10pt),
  radius: 10pt,
)[#text(size: 28pt, fill: accent, font: font-secondary)[#name]]
#let discovery-row(kind, name, meta, reason, path) = {
  grid(
    columns: (240pt, 1fr),
    column-gutter: 32pt,
    align: horizon,
    portrait(path, 240pt),
    [
      #text(size: 26pt, fill: muted, font: font-secondary)[#kind]
      #linebreak()
      #text(size: 44pt, weight: "bold")[#name]
      #linebreak()
      #text(size: 30pt, fill: accent)[#meta]
      #linebreak()
      #v(10pt)
      #text(size: 28pt, fill: muted)[#reason]
    ],
  )
  v(22pt)
}
#let waffle-cell(fill) = box(width: 100%, height: 24pt, fill: fill, radius: 4pt)
`;

  const topArtist = topArtists[0] || null;
  const topAlbum = topAlbums[0] || null;
  const topTrack = topTracks[0] || null;

  // 1. Cover: a collage of the top four portraits above the year.
  const coverPortraits = [...artistImageBy.values()].slice(0, 4);
  const coverCollage = coverPortraits.length
    ? `#align(center)[#grid(
  columns: (300pt, 300pt),
  column-gutter: 12pt,
  row-gutter: 12pt,
  ${coverPortraits.map((imagePath) => `portrait(${pathArg(imagePath)}, 300pt)`).join(',\n  ')}
)]`
    : '';

  // 2. Year in numbers: the deck's standalone summary, in the monthly story's
  // language, so a reader can post this slide alone.
  const mosaic = (Array.isArray(topArtistsImages) ? topArtistsImages : [])
    .filter((entry) => entry.imagePath)
    .slice(0, 8);
  const mosaicBlock = mosaic.length
    ? `#align(center)[#grid(
  columns: (190pt, 190pt, 190pt, 190pt),
  column-gutter: 8pt,
  row-gutter: 8pt,
  ${mosaic.map((entry) => `portrait(${pathArg(entry.imagePath)}, 190pt)`).join(',\n  ')},
)]`
    : '';
  const highlightRows = [
    topArtist
      ? `#highlight-row("Top artist", ${typstString(truncateDeckLabel(topArtist.name, 60))}, ${typstString(
          `${formatDeckNumber(topArtist.playcount)} plays`
        )}, ${pathArg(artistImageBy.get(topArtist.name))})`
      : '',
    topAlbum
      ? `#highlight-row("Top album", ${typstString(truncateDeckLabel(topAlbum.name, 60))}, ${typstString(
          truncateDeckLabel(`${topAlbum.artist} · ${formatDeckNumber(topAlbum.playcount)} plays`, 60)
        )}, ${pathArg(albumCoverBy.get(topAlbum.key) || artistImageBy.get(topAlbum.artist))})`
      : '',
    topTrack
      ? `#highlight-row("Top track", ${typstString(truncateDeckLabel(topTrack.name, 60))}, ${typstString(
          truncateDeckLabel(`${topTrack.artist} · ${formatDeckNumber(topTrack.playcount)} plays`, 60)
        )}, ${pathArg(trackCoverBy.get(topTrack.key) || artistImageBy.get(topTrack.artist))})`
      : '',
  ]
    .filter(Boolean)
    .join('\n#v(8pt)\n');
  const summaryTags = topTags.slice(0, 6);
  const tagChips = summaryTags.length
    ? `#text(size: 26pt, fill: muted, font: font-secondary)[Top tags]
#v(10pt)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 12pt,
  row-gutter: 12pt,
  ${summaryTags.map((tag) => `tag-chip("${escapeTypstMarkup(tag.name)}")`).join(',\n  ')},
)`
    : '';

  // 3. Monthly-style summary: the default monthly story with a year of data.
  // The cloud gets a fixed height (the monthly report leaves it `auto`, which
  // silently clips its own single page) so the deck's page cannot spill. The
  // mosaic uses fixed squares: provider artwork can be portrait, and an
  // auto-height strip of tall images would push the cloud off the page.
  const monthlyUsername = escapeTypstMarkup(truncateDeckLabel(displayName || data?.userInfo?.username || '', 60));
  const monthlyTags = topTags.slice(0, 30);
  const monthlyMosaic = mosaicBlock;
  const monthlyCloud = monthlyTags.length
    ? renderTagCloud(monthlyTags, { height: 280, minSize: 28, maxSize: 92 })
    : '';
  const monthlyBody = buildMonthlyStoryBody(
    {
      username: monthlyUsername,
      dateRange: String(year),
      plays: formatDeckNumber(plays),
      unitLabel: 'plays',
      listeningTime: listeningText,
      uniqueArtists: formatDeckNumber(summary.uniqueArtists),
      uniqueAlbums: formatDeckNumber(summary.uniqueAlbums),
      uniqueTracks: formatDeckNumber(summary.uniqueTracks),
      topArtist: topArtist
        ? {
            name: escapeTypstMarkup(truncateDeckLabel(topArtist.name, 64)),
            playcount: formatDeckNumber(topArtist.playcount),
          }
        : { name: '—', playcount: 0 },
      topAlbum: topAlbum
        ? {
            name: escapeTypstMarkup(truncateDeckLabel(topAlbum.name, 64)),
            artist: escapeTypstMarkup(truncateDeckLabel(topAlbum.artist, 52)),
            playcount: formatDeckNumber(topAlbum.playcount),
          }
        : { name: '—', artist: '', playcount: 0 },
      topTrack: topTrack
        ? {
            name: escapeTypstMarkup(truncateDeckLabel(topTrack.name, 64)),
            artist: escapeTypstMarkup(truncateDeckLabel(topTrack.artist, 52)),
            playcount: formatDeckNumber(topTrack.playcount),
          }
        : { name: '—', artist: '', playcount: 0 },
      artistImagePath: topArtist ? artistImageBy.get(topArtist.name) || null : null,
      albumImagePath: topAlbum
        ? albumCoverBy.get(topAlbum.key) || artistImageBy.get(topAlbum.artist) || null
        : null,
      trackImagePath: topTrack
        ? trackCoverBy.get(topTrack.key) || artistImageBy.get(topTrack.artist) || null
        : null,
      artistMosaic: monthlyMosaic,
      tagCloud: monthlyCloud,
      footerText: 'Generated by Story.report',
      flags: {
        statistics: true,
        mosaic: Boolean(monthlyMosaic),
        topItems: true,
        wordCloud: true,
        genreBars: false,
        optionalModules: false,
      },
    },
    {
      textMutedHex: textColor,
      secondaryHex: accentColorHex,
      fontSecondaryVar: 'font-secondary',
      topItemImageWidth: 144,
    }
  );

  // 4. Top artists with portraits and a share map: one square is one percent of
  // the year's plays, so the accent area is the share the list states. Rows are
  // cells of one grid so the spacing is exact and the list cannot drift apart.
  const artistCells = topArtists.slice(0, 10).flatMap((artist) => {
    const share = sharePercent(artist.playcount, plays);
    return [
      `[#text(size: 28pt, fill: muted)[${artist.rank}]]`,
      `portrait(${pathArg(artistImageBy.get(artist.name))}, 84pt)`,
      `[#text(size: 36pt, weight: "bold")[${escapeTypstMarkup(truncateDeckLabel(artist.name, 60))}]]`,
      `align(right)[
    #text(size: 26pt, fill: muted, font: font-secondary)[${escapeTypstMarkup(
      `${formatDeckNumber(artist.playcount)} plays`
    )}]
    #linebreak()
    #text(size: 30pt, weight: "bold", fill: accent)[${escapeTypstMarkup(share)}]
  ]`,
    ];
  });
  const artistGrid = artistCells.length
    ? `#grid(
  columns: (46pt, 84pt, 1fr, auto),
  column-gutter: 18pt,
  row-gutter: 16pt,
  align: horizon,
  ${artistCells.join(',\n  ')},
)`
    : '';
  const shareArtists = topArtists.slice(0, 10);
  const shareCells = waffleCells(shareArtists.map((artist) => Number(artist.playcount) || 0));
  const othersCells = Math.max(0, 100 - shareCells.reduce((sum, value) => sum + value, 0));
  const waffle = shareArtists.length
    ? `#grid(
  columns: (1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr, 1fr),
  column-gutter: 5pt,
  row-gutter: 5pt,
  ${[
    ...shareCells.map(
      (count, index) =>
        Array.from(
          { length: count },
          () => `waffle-cell(${index === 0 ? 'accent' : `accent.transparentize(${Math.min(65, 6 + index * 6)}%)`})`
        ).join(',\n  ')
    ).filter(Boolean),
    ...Array.from({ length: othersCells }, () => 'waffle-cell(faint)'),
  ]
    .filter(Boolean)
    .join(',\n  ')},
)`
    : '';

  // 5. Album covers; an album without a cover falls back to its artist portrait.
  const albumCards = topAlbums.slice(0, 12).map((album) => {
    const cover = albumCoverBy.get(album.key) || artistImageBy.get(album.artist) || null;
    return `album-card(${pathArg(cover)}, 140pt, ${typstString(
      truncateDeckLabel(album.name, 34)
    )}, ${typstString(truncateDeckLabel(album.artist, 34))})`;
  });
  const albumGrid = albumCards.length
    ? `#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 20pt,
  row-gutter: 12pt,
  ${albumCards.join(',\n  ')},
)`
    : '';

  // 6. Tracks with their album cover, in one grid like the artist list.
  const trackCells = topTracks.slice(0, 12).flatMap((track) => {
    const meta = `${formatDeckNumber(track.playcount)} plays · ${sharePercent(track.playcount, plays)}`;
    const cover = trackCoverBy.get(track.key) || artistImageBy.get(track.artist) || null;
    return [
      `[#text(size: 28pt, fill: muted)[${track.rank}]]`,
      `portrait(${pathArg(cover)}, 84pt)`,
      `[#text(size: 36pt, weight: "bold")[${escapeTypstMarkup(truncateDeckLabel(track.name, 60))}]]`,
      `[#text(size: 28pt, fill: accent)[${escapeTypstMarkup(meta)}]]`,
    ];
  });
  const trackGrid = trackCells.length
    ? `#grid(
  columns: (46pt, 84pt, 1fr, auto),
  column-gutter: 18pt,
  row-gutter: 12pt,
  align: horizon,
  ${trackCells.join(',\n  ')},
)`
    : '';

  // 7. Discovery: what the listener might like next. Suggestions, not plays.
  const DISCOVERY_KIND_LABELS = {
    artist: 'Artist you might like',
    album: 'Album you might like',
    track: 'Track you might like',
  };
  const discoverySuggestions = Array.isArray(discovery?.suggestions) ? discovery.suggestions : [];
  const discoveryRows = discoverySuggestions
    .map((suggestion) => {
      const kind = DISCOVERY_KIND_LABELS[suggestion.kind] || 'Suggestion';
      const meta =
        [
          suggestion.artist && suggestion.artist !== suggestion.name ? suggestion.artist : null,
          suggestion.year || suggestion.release || null,
        ]
          .filter(Boolean)
          .join(' · ') || (suggestion.kind === 'artist' ? 'A similar artist' : '');
      return `#discovery-row(${typstString(kind)}, ${typstString(
        truncateDeckLabel(suggestion.name, 54)
      )}, ${typstString(truncateDeckLabel(meta, 70))}, ${typstString(
        truncateDeckLabel(suggestion.reason || '', 86)
      )}, ${pathArg(suggestion.imagePath)})`;
    })
    .join('\n');
  const discoveryTags = topTags.slice(0, 5);
  const discoveryPanel = `#panel[
  #text(size: 30pt, weight: "bold")[Your year in context]
  #v(12pt)
  #text(size: 28pt, fill: muted)[
    ${formatDeckNumber(plays)} plays across ${formatDeckNumber(summary.uniqueArtists)} artists,
    ${formatDeckNumber(summary.uniqueAlbums)} albums and ${formatDeckNumber(
      summary.uniqueTracks
    )} tracks — these picks look outside that rotation.
  ]
  ${
    discoveryTags.length
      ? `#v(18pt)
  #grid(
    columns: (1fr, 1fr, 1fr),
    column-gutter: 10pt,
    row-gutter: 10pt,
    ${discoveryTags.map((tag) => `tag-chip("${escapeTypstMarkup(tag.name)}")`).join(',\n    ')}
  )`
      : ''
  }
]`;
  const discoveryBody =
    discoveryRows ||
    `#align(center)[
  #text(size: 30pt, fill: muted)[No suggestions this year — the discovery lookups had nothing to add.]
]`;

  // 8. Genres: a fading accent bar chart plus the same primaviz tag cloud the
  // monthly report uses, drawn large enough to fill the rest of the slide.
  const genreTags = topTags.slice(0, 12);
  const genreChart = genreTags.length
    ? `#horizontal-bar-chart(
  (
    labels: (${genreTags.map((tag) => typstString(tag.name)).join(', ')}),
    values: (${genreTags.map((tag) => Number(tag.count) || 0).join(', ')}),
  ),
  width: 100%,
  height: 420pt,
  bar-height: 0.62,
  show-values: true,
  theme: ${fadeTheme(genreTags.length)},
)`
    : '';
  const cloudTags = topTags.slice(0, 30);
  const tagCloud = cloudTags.length
    ? renderTagCloud(cloudTags, { height: 840, minSize: 30, maxSize: 110 })
    : '';

  // 9. Months: plays, albums and unique artists per month.
  const monthLabels = months.map((month) => typstString(month.label || month.short)).join(', ');
  const monthPlays = months.map((month) => Number(month.count) || 0);
  const monthChart = months.length
    ? `#bar-chart(
  (
    labels: (${monthLabels}),
    values: (${monthPlays.join(', ')}),
  ),
  width: 100%,
  height: 640pt,
  bar-width: 0.72,
  show-values: true,
  theme: ${peakTheme(monthPlays)},
)`
    : '';
  const monthAlbumsChart = months.length
    ? `#bar-chart(
  (
    labels: (${monthLabels}),
    values: (${months.map((month) => Number(month.albums) || 0).join(', ')}),
  ),
  width: 100%,
  height: 340pt,
  bar-width: 0.66,
  show-values: false,
  theme: ${chartTheme},
)`
    : '';
  const monthArtistChart = months.length
    ? `#bar-chart(
  (
    labels: (${monthLabels}),
    values: (${months.map((month) => Number(month.artists) || 0).join(', ')}),
  ),
  width: 100%,
  height: 340pt,
  bar-width: 0.66,
  show-values: false,
  theme: ${chartTheme},
)`
    : '';
  const monthExtras =
    months.length && monthAlbumsChart
      ? `#grid(
  columns: (1fr, 1fr),
  column-gutter: 28pt,
  [
    #text(size: 26pt, fill: muted, font: font-secondary)[Albums per month]
    #v(8pt)
    ${monthAlbumsChart}
  ],
  [
    #text(size: 26pt, fill: muted, font: font-secondary)[Artists per month]
    #v(8pt)
    ${monthArtistChart}
  ],
)`
      : '';

  // 10. Hour and weekday bars, the weekday x hour heatmap and the daily
  // calendar from primaviz. Peaks are painted with the accent.
  const hourChart = `#bar-chart(
  (
    labels: (${hours.map((_, hour) => typstString(String(hour).padStart(2, '0'))).join(', ')}),
    values: (${hours.map((value) => Number(value) || 0).join(', ')}),
  ),
  width: 100%,
  height: 270pt,
  bar-width: 0.68,
  show-values: false,
  theme: ${peakTheme(hours)},
)`;
  const weekdayChart = `#bar-chart(
  (
    labels: ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"),
    values: (${weekdays.map((value) => Number(value) || 0).join(', ')}),
  ),
  width: 100%,
  height: 225pt,
  bar-width: 0.6,
  show-values: false,
  theme: ${peakTheme(
    // playsByWeekday returns Monday first; the peak palette must follow that order.
    weekdays
  )},
)`;
  const hourWeekday = summary.hourWeekday || {};
  const hourWeekdayValues = Array.isArray(hourWeekday.values) ? hourWeekday.values : [];
  const hasHourWeekday = hourWeekdayValues.some(
    (row) => Array.isArray(row) && row.some((value) => Number(value) > 0)
  );
  const hourWeekdayHeatmap =
    hasHourWeekday && hourWeekdayValues.length === 7
      ? `#heatmap(
  (
    rows: (${(hourWeekday.rows || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
      .map((row) => typstString(row))
      .join(', ')}),
    cols: (${(hourWeekday.cols ||
      Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')))
      .map((col) => typstString(col))
      .join(', ')}),
    values: (${hourWeekdayValues
      .map((row) => `(${row.map((value) => Number(value) || 0).join(', ')})`)
      .join(', ')}),
  ),
  cell-size: 20pt,
  show-values: false,
  show-legend: false,
  palette: (rgb("#2b2b2b"), rgb("${accentColorHex}")),
  theme: ${chartTheme},
)`
      : '';
  const hourWeekdayBlock = hourWeekdayHeatmap
    ? `#text(size: 26pt, fill: muted, font: font-secondary)[Weekday by hour]
#v(8pt)
${hourWeekdayHeatmap}`
    : '';
  const calendarHeatmap = daily.length
    ? `#calendar-heatmap(
  (
    dates: (${daily.map((day) => typstString(day.date)).join(', ')}),
    values: (${daily.map((day) => Number(day.count) || 0).join(', ')}),
  ),
  cell-size: 14pt,
  show-month-labels: true,
  show-day-labels: true,
  palette: (rgb("#2b2b2b"), rgb("${accentColorHex}")),
  theme: ${chartTheme},
)`
    : '';

  // 11. Records.
  const records = [
    [
      busiestDay ? formatDeckNumber(busiestDay.plays) : '—',
      'plays on your busiest day',
      busiestDay ? busiestDay.label : 'no plays',
    ],
    [
      busiestWeek ? formatDeckNumber(busiestWeek.count) : '—',
      'plays in your busiest week',
      busiestWeek ? busiestWeek.label : 'no plays',
    ],
    [
      `${streak.days} ${streak.days === 1 ? 'day' : 'days'}`,
      'longest streak of days with a play',
      streak.from ? `${streak.from} → ${streak.to}` : 'no streak',
    ],
    [
      formatDeckNumber(activeDays),
      'days with at least one play',
      `${sharePercent(activeDays, daily.length)} of the year`,
    ],
    [
      `${Math.round(concentrationShare * 100)}%`,
      'of plays by your top 5 artists',
      `${formatDeckNumber(plays)} plays in total`,
    ],
    [averagePerActiveDay.toFixed(1), 'plays per active day', summary.busiestMonth ? `busiest month: ${summary.busiestMonth.label}` : ''],
    [
      listeningText,
      'of listening',
      summary.quietestMonth ? `quietest month: ${summary.quietestMonth.label}` : '',
    ],
    [
      formatDeckNumber(summary.uniqueArtists),
      'different artists',
      topArtist ? truncateDeckLabel(`top: ${topArtist.name}`, 60) : '',
    ],
  ];
  const recordCards = records.map(
    ([value, label, sub]) =>
      `record-card(${typstString(value)}, ${typstString(label)}, ${typstString(sub)})`
  );

  const topArtistPortrait = topArtist
    ? `#align(center)[#portrait(${pathArg(artistImageBy.get(topArtist.name))}, 560pt)]`
    : '';

  const slides = {
    // 1. Cover
    cover: `#kicker[Story.report · Yearly wrapped]
#v(18pt)
#text(size: 36pt, fill: muted, font: font-secondary)[${escapeTypstMarkup(
      truncateDeckLabel(displayName, 80)
    )}]
#v(24pt)
${coverCollage}
#v(20pt)
#text(size: 170pt, weight: "bold")[${year}]
#v(4pt)
#text(size: 64pt, fill: accent)[${formatDeckNumber(plays)} plays]
#v(10pt)
#text(size: 36pt)[${listeningText} of listening${summary.listeningEstimated ? ' · estimated' : ''}]
#v(1fr)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  stat("${formatDeckNumber(summary.uniqueArtists)}", "artists"),
  stat("${formatDeckNumber(summary.uniqueAlbums)}", "albums"),
  stat("${formatDeckNumber(summary.uniqueTracks)}", "tracks"),
)
#deck-footer()`,

    // 2. Year in numbers
    summary: `#kicker[Story.report · ${year} · Year in numbers]
#v(14pt)
#slide-title[Your year, at a glance]
#title-rule
#v(26pt)
#grid(
  columns: (1fr, 1fr),
  column-gutter: 40pt,
  stat("${formatDeckNumber(plays)}", "plays"),
  stat(${typstString(listeningText)}, "of listening", size: 62pt),
)
#v(24pt)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  stat("${formatDeckNumber(summary.uniqueArtists)}", "artists"),
  stat("${formatDeckNumber(summary.uniqueAlbums)}", "albums"),
  stat("${formatDeckNumber(summary.uniqueTracks)}", "tracks"),
)
${mosaicBlock ? `#v(24pt)\n${mosaicBlock}\n` : ''}${highlightRows ? `#v(22pt)\n${highlightRows}\n` : ''}${tagChips ? `#v(22pt)\n${tagChips}\n` : ''}#deck-footer()`,

    // 3. Monthly-style summary (drawn with the monthly report's own body)
    monthly: `#page(margin: ${MONTHLY_MARGIN})[
#set text(size: 11pt)
#set par(leading: 0.65em)
${monthlyBody}
]`,

    // 4. Top artists
    artists: `#kicker[Top artists]
#v(6pt)
#slide-title[Your year in voices]
#title-rule
#v(12pt)
${waffle}
#v(10pt)
#text(size: 24pt, fill: muted, font: font-secondary)[One square is 1% of your plays · top 10 artists in accent]
#v(22pt)
${artistGrid}
#deck-footer()`,

    // 5. Albums
    albums: `#kicker[Records on repeat]
#v(6pt)
#slide-title[The albums on repeat]
#title-rule
#v(14pt)
${albumGrid}
#v(12pt)
#text(size: 26pt, fill: muted)[Top ${Math.min(12, topAlbums.length)} of ${formatDeckNumber(
      summary.uniqueAlbums
    )} albums]
#deck-footer()`,

    // 6. Tracks
    tracks: `#kicker[Songs you wore out]
#v(6pt)
#slide-title[The tracks on repeat]
#title-rule
#v(18pt)
${trackGrid}
#v(10pt)
#text(size: 26pt, fill: muted)[Top ${Math.min(12, topTracks.length)} of ${formatDeckNumber(
      summary.uniqueTracks
    )} tracks]
#deck-footer()`,

    // 7. Discovery
    discovery: `#kicker[Beyond your rotation]
#v(6pt)
#slide-title[What you might like next]
#title-rule
#v(16pt)
${discoveryBody}
#v(18pt)
${discoveryPanel}
#v(14pt)
#text(size: 24pt, fill: muted, font: font-secondary)[Suggestions from ListenBrainz similarity and collaborative-filtering data — not plays from this year.]
#deck-footer()`,

    // 8. Genres
    genres: `#kicker[What the year sounded like]
#v(6pt)
#slide-title[The genres you lived in]
#title-rule
#v(14pt)
${genreChart}
#v(22pt)
#text(size: 28pt, weight: "bold", font: font-secondary)[Top tags]
#v(6pt)
${tagCloud}
#deck-footer()`,

    // 9. Months
    months: `#kicker[Month by month]
#v(6pt)
#slide-title[How the year unfolded]
#title-rule
#v(14pt)
${monthChart}
#v(18pt)
${monthExtras}
#v(24pt)
#text(size: 36pt)[Busiest month: #text(fill: accent)[${
      summary.busiestMonth
        ? `${summary.busiestMonth.label} · ${formatDeckNumber(summary.busiestMonth.count)} plays`
        : '—'
    }]]
#v(8pt)
#text(size: 36pt)[Quietest month: #text(fill: accent)[${
      summary.quietestMonth
        ? `${summary.quietestMonth.label} · ${formatDeckNumber(summary.quietestMonth.count)} plays`
        : '—'
    }]]
#deck-footer()`,

    // 10. Listening clock
    clock: `#kicker[When you listened]
#v(6pt)
#slide-title[Your listening clock]
#title-rule
#v(14pt)
#align(center)[
  #text(size: 26pt, fill: muted, font: font-secondary)[Plays by hour · peak in accent]
  #v(8pt)
  #box(width: 84%)[${hourChart}]
]
#v(16pt)
#align(center)[
  #text(size: 26pt, fill: muted, font: font-secondary)[Plays by weekday]
  #v(8pt)
  #box(width: 62%)[${weekdayChart}]
]
#v(18pt)
#text(size: 26pt, fill: muted, font: font-secondary)[Every day of the year]
#v(8pt)
${calendarHeatmap}
#v(10pt)
${hourWeekdayBlock}
#v(18pt)
#text(size: 32pt)[Peak hour: #text(fill: accent)[${String(summary.hour?.hour ?? 0).padStart(2, '0')}:00]] #text(size: 26pt, fill: muted)[· favourite weekday: #text(fill: accent)[${summary.weekday?.label || '—'}]]
#deck-footer()`,

    // 11. Records
    records: `#kicker[The year in records]
#v(6pt)
#slide-title[Numbers worth posting]
#title-rule
#v(20pt)
#grid(
  columns: (1fr, 1fr),
  column-gutter: 44pt,
  row-gutter: 44pt,
  ${recordCards.join(',\n  ')},
)
#v(28pt)
#panel[
  #grid(
    columns: (180pt, 1fr),
    column-gutter: 30pt,
    align: horizon,
    portrait(${pathArg(topArtist ? artistImageBy.get(topArtist.name) : null)}, 150pt),
    [
      #text(size: 26pt, fill: muted, font: font-secondary)[Your most played artist]
      #linebreak()
      #text(size: 46pt, weight: "bold")[${escapeTypstMarkup(
        truncateDeckLabel(topArtist?.name || '—', 54)
      )}]
      #linebreak()
      #text(size: 32pt, fill: accent)[${
        topArtist
          ? `${formatDeckNumber(topArtist.playcount)} plays · ${sharePercent(topArtist.playcount, plays)}`
          : ''
      }]
    ],
  )
]
#deck-footer()`,

    // 12. Closing
    closing: `#kicker[Until next year]
#v(20pt)
#text(size: 200pt, weight: "bold")[${year}]
#v(14pt)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  stat("${formatDeckNumber(plays)}", "plays"),
  stat("${listeningText}", "of listening", size: 62pt),
  stat("${formatDeckNumber(summary.uniqueArtists)}", "artists"),
)
#v(28pt)
${topArtistPortrait}
#v(24pt)
#align(center)[
  #text(size: 26pt, fill: muted, font: font-secondary)[Your top artist]
  #linebreak()
  #text(size: 60pt, weight: "bold")[${escapeTypstMarkup(
    truncateDeckLabel(topArtist?.name || '—', 54)
  )}]
  #linebreak()
  #text(size: 34pt, fill: accent)[${topArtist ? `${formatDeckNumber(topArtist.playcount)} plays` : ''}]
]
#v(1fr)
#align(center)[
  #text(size: 32pt)[Make ${year + 1} count too.]
]
#deck-footer()`,
  };

  return `${preamble}
${SLIDES.map((name) => (name === 'monthly' ? slides[name] : `#page[\n${slides[name]}\n]`)).join('\n\n')}`.trimEnd();
}


