/**
 * Yearly wrapped deck template.
 *
 * Pure string builder: no I/O and no globals. `index.js` resolves fonts, colours,
 * the listening-time unit and the tag cloud, then calls this module, so a fixture
 * can render the deck without a network fetch.
 */

import { escapeTypstMarkup } from './typst-text.js';

/** @param {number} value */
export function formatDeckNumber(value) {
  return new Intl.NumberFormat('en-GB').format(Number(value) || 0);
}

/** Percent of a total, rounded, as plain text. */
export function sharePercent(part, total) {
  if (!total) return '0%';
  return `${Math.round((Number(part) / Number(total)) * 100)}%`;
}

// Slide order. The exported count is the single source of truth for the compiler
// check, the fixture render and the slide labels in the web UI.
const SLIDES = ['cover', 'summary', 'artists', 'albums', 'tracks', 'discovery', 'genres', 'months', 'clock', 'records', 'closing'];

export const WRAPPED_SLIDE_COUNT = SLIDES.length;

/**
 * @param {{
 *   summary: object,
 *   userInfo?: object,
 *   topArtistsImages?: Array,
 *   albumCovers?: Array,
 *   trackCovers?: Array,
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
 *   renderTagCloud: (tags: Array, options: { height: number }) => string,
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
  palette: (rgb("${accentColorHex}"),),
  text-color: rgb("${textColor}"),
  text-color-light: rgb("#8a8a8a"),
  background: rgb("${bgColorHex}"),
  border-color: rgb("#333333"),
  base-size: 16pt,
  base-gap: 8pt,
)`;

  const preamble = `#import "@preview/fontawesome:0.6.0": *
#import "@preview/primaviz:0.12.1": word-cloud, bar-chart, horizontal-bar-chart, heatmap, calendar-heatmap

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
#let font-secondary = ${secondarySpec}

#let kicker(body) = {
  set text(size: 24pt, fill: muted, tracking: 2pt, font: font-secondary)
  body
}
#let slide-title(body) = {
  set text(size: 60pt, weight: "bold")
  body
}
#let portrait(path, size) = if path == none {
  rect(width: size, height: size, fill: rgb("#242424"))
} else {
  image(path, width: size, height: size, fit: "cover")
}
#let stat(value, label, size: 60pt) = [
  #text(size: size, weight: "bold")[#value]
  #linebreak()
  #text(size: 24pt, fill: muted, font: font-secondary)[#label]
]
#let artist-row(rank, name, meta, path) = {
  grid(
    columns: (40pt, 96pt, 1fr, auto),
    column-gutter: 18pt,
    align: horizon,
    [#text(size: 24pt, fill: muted)[#rank]],
    portrait(path, 96pt),
    [#text(size: 34pt, weight: "bold")[#name]],
    [#text(size: 24pt, fill: accent)[#meta]],
  )
  v(8pt)
}
#let album-card(path, name, artist) = [
  #portrait(path, 196pt)
  #v(8pt)
  #text(size: 24pt, weight: "bold")[#name]
  #linebreak()
  #text(size: 22pt, fill: muted)[#artist]
]
#let track-row(path, name, meta) = {
  grid(
    columns: (80pt, 1fr, auto),
    column-gutter: 18pt,
    align: horizon,
    portrait(path, 80pt),
    [#text(size: 32pt, weight: "bold")[#name]],
    [#text(size: 24pt, fill: accent)[#meta]],
  )
  v(6pt)
}
#let record-card(value, label, sub) = [
  #text(size: 54pt, weight: "bold")[#value]
  #v(2pt)
  #text(size: 24pt, fill: muted, font: font-secondary)[#label]
  #v(2pt)
  #text(size: 22pt, fill: accent, font: font-secondary)[#sub]
]
#let highlight-row(label, name, meta, path) = {
  grid(
    columns: (120pt, 76pt, 1fr, auto),
    column-gutter: 16pt,
    align: horizon,
    [#text(size: 22pt, fill: muted, font: font-secondary)[#label]],
    portrait(path, 76pt),
    [#text(size: 30pt, weight: "bold")[#name]],
    [#text(size: 24pt, fill: accent)[#meta]],
  )
}
#let tag-chip(name) = box(
  fill: rgb("#242424"),
  inset: (x: 14pt, y: 8pt),
  radius: 8pt,
)[#text(size: 22pt, fill: accent, font: font-secondary)[#name]]
#let discovery-row(kind, name, meta, reason, path) = {
  grid(
    columns: (200pt, 1fr),
    column-gutter: 28pt,
    align: horizon,
    portrait(path, 200pt),
    [
      #text(size: 20pt, fill: muted, font: font-secondary)[#kind]
      #linebreak()
      #text(size: 36pt, weight: "bold")[#name]
      #linebreak()
      #text(size: 24pt, fill: accent)[#meta]
      #linebreak()
      #v(6pt)
      #text(size: 22pt, fill: muted)[#reason]
    ],
  )
  v(30pt)
}
`;

  // 1. Cover: a collage of the top four portraits above the year.
  const coverPortraits = [...artistImageBy.values()].slice(0, 4);
  const coverCollage = coverPortraits.length
    ? `#grid(
  columns: (1fr, 1fr),
  column-gutter: 10pt,
  row-gutter: 10pt,
  ${coverPortraits.map((imagePath) => `portrait(${pathArg(imagePath)}, 400pt)`).join(',\n  ')}
)`
    : '';

  // 2. Year in numbers: the deck's standalone summary, in the monthly story's
  // language, so a reader can post this slide alone.
  const mosaic = (Array.isArray(topArtistsImages) ? topArtistsImages : [])
    .filter((entry) => entry.imagePath)
    .slice(0, 8);
  const mosaicBlock = mosaic.length
    ? `#grid(
  columns: (1fr, 1fr, 1fr, 1fr),
  column-gutter: 10pt,
  row-gutter: 10pt,
  ${mosaic.map((entry) => `portrait(${pathArg(entry.imagePath)}, 210pt)`).join(',\n  ')},
)`
    : '';
  const topArtist = topArtists[0] || null;
  const topAlbum = topAlbums[0] || null;
  const topTrack = topTracks[0] || null;
  const highlightRows = [
    topArtist
      ? `#highlight-row("Top artist", ${typstString(topArtist.name)}, ${typstString(
          `${formatDeckNumber(topArtist.playcount)} plays`
        )}, ${pathArg(artistImageBy.get(topArtist.name))})`
      : '',
    topAlbum
      ? `#highlight-row("Top album", ${typstString(topAlbum.name)}, ${typstString(
          `${topAlbum.artist} · ${formatDeckNumber(topAlbum.playcount)} plays`
        )}, ${pathArg(albumCoverBy.get(topAlbum.key) || artistImageBy.get(topAlbum.artist))})`
      : '',
    topTrack
      ? `#highlight-row("Top track", ${typstString(topTrack.name)}, ${typstString(
          `${topTrack.artist} · ${formatDeckNumber(topTrack.playcount)} plays`
        )}, ${pathArg(trackCoverBy.get(topTrack.key) || artistImageBy.get(topTrack.artist))})`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const summaryTags = topTags.slice(0, 6);
  const tagChips = summaryTags.length
    ? `#text(size: 22pt, fill: muted, font: font-secondary)[Top tags]
#v(8pt)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 10pt,
  row-gutter: 10pt,
  ${summaryTags.map((tag) => `tag-chip("${escapeTypstMarkup(tag.name)}")`).join(',\n  ')},
)`
    : '';

  // 3. Top artists with portraits.
  const artistRows = topArtists
    .slice(0, 10)
    .map((artist) => {
      const meta = `${formatDeckNumber(artist.playcount)} plays · ${sharePercent(artist.playcount, plays)}`;
      return `#artist-row(${artist.rank}, ${typstString(artist.name)}, ${typstString(meta)}, ${pathArg(
        artistImageBy.get(artist.name)
      )})`;
    })
    .join('\n');

  // 4. Album covers; an album without a cover falls back to its artist portrait.
  const albumCards = topAlbums.slice(0, 12).map((album) => {
    const cover = albumCoverBy.get(album.key) || artistImageBy.get(album.artist) || null;
    return `album-card(${pathArg(cover)}, ${typstString(album.name)}, ${typstString(album.artist)})`;
  });
  const albumGrid = albumCards.length
    ? `#grid(
  columns: (1fr, 1fr, 1fr, 1fr),
  column-gutter: 18pt,
  row-gutter: 26pt,
  ${albumCards.join(',\n  ')},
)`
    : '';

  // 5. Tracks with their album cover.
  const trackRows = topTracks
    .slice(0, 12)
    .map((track) => {
      const meta = `${track.artist} · ${formatDeckNumber(track.playcount)} plays`;
      const cover = trackCoverBy.get(track.key) || artistImageBy.get(track.artist) || null;
      return `#track-row(${pathArg(cover)}, ${typstString(track.name)}, ${typstString(meta)})`;
    })
    .join('\n');

  // 6. Discovery: what the listener might like next. Suggestions, not plays.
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
      return `#discovery-row(${typstString(kind)}, ${typstString(suggestion.name)}, ${typstString(
        meta
      )}, ${typstString(suggestion.reason || '')}, ${pathArg(suggestion.imagePath)})`;
    })
    .join('\n');
  const discoveryBody =
    discoveryRows ||
    `#align(center)[
  #text(size: 28pt, fill: muted)[No suggestions this year — the discovery lookups had nothing to add.]
]`;

  // 7. Genres: a primaviz bar chart plus the same primaviz tag cloud the monthly
  // report uses.
  const genreTags = topTags.slice(0, 8);
  const genreChart = genreTags.length
    ? `#horizontal-bar-chart(
  (
    labels: (${genreTags.map((tag) => typstString(tag.name)).join(', ')}),
    values: (${genreTags.map((tag) => Number(tag.count) || 0).join(', ')}),
  ),
  width: 100%,
  bar-height: 0.55,
  show-values: true,
  theme: ${chartTheme},
)`
    : '';
  // The wrapped deck keeps a fixed height so the cloud cannot grow past its slide.
  const tagCloud = genreTags.length ? renderTagCloud(genreTags, { height: 160 }) : '';

  // 7. Months: plays, listening time and unique artists per month.
  const monthLabels = months.map((month) => typstString(month.label || month.short)).join(', ');
  const monthChart = months.length
    ? `#bar-chart(
  (
    labels: (${monthLabels}),
    values: (${months.map((month) => Number(month.count) || 0).join(', ')}),
  ),
  width: 100%,
  height: 500pt,
  bar-width: 0.72,
  show-values: true,
  theme: ${chartTheme},
)`
    : '';
  const monthListeningChart = months.length
    ? `#bar-chart(
  (
    labels: (${monthLabels}),
    values: (${months.map((month) => Math.round((Number(month.listeningMs) || 0) / 60000)).join(', ')}),
  ),
  width: 100%,
  height: 230pt,
  bar-width: 0.7,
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
  height: 230pt,
  bar-width: 0.7,
  show-values: false,
  theme: ${chartTheme},
)`
    : '';
  const monthExtras =
    months.length && monthListeningChart
      ? `#grid(
  columns: (1fr, 1fr),
  column-gutter: 28pt,
  [
    #text(size: 22pt, fill: muted, font: font-secondary)[Listening time per month]
    #v(6pt)
    ${monthListeningChart}
  ],
  [
    #text(size: 22pt, fill: muted, font: font-secondary)[Artists per month]
    #v(6pt)
    ${monthArtistChart}
  ],
)`
      : '';

  // 8. Hour and weekday bars, the weekday × hour heatmap and the daily calendar
  // from primaviz. The matrix comes from the wrapped summary; older caches
  // without it fall back to an empty grid.
  const hourChart = `#bar-chart(
  (
    labels: (${hours.map((_, hour) => typstString(String(hour).padStart(2, '0'))).join(', ')}),
    values: (${hours.map((value) => Number(value) || 0).join(', ')}),
  ),
  width: 100%,
  height: 250pt,
  bar-width: 0.68,
  show-values: false,
  theme: ${chartTheme},
)`;
  const weekdayChart = `#bar-chart(
  (
    labels: ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"),
    values: (${weekdays.map((value) => Number(value) || 0).join(', ')}),
  ),
  width: 100%,
  height: 230pt,
  bar-width: 0.6,
  show-values: false,
  theme: ${chartTheme},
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
    cols: (${(hourWeekday.cols || Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')))
      .map((col) => typstString(col))
      .join(', ')}),
    values: (${hourWeekdayValues
      .map((row) => `(${row.map((value) => Number(value) || 0).join(', ')})`)
      .join(', ')}),
  ),
  cell-size: 24pt,
  show-values: false,
  show-legend: false,
  palette: (rgb("#2b2b2b"), rgb("${accentColorHex}")),
  theme: ${chartTheme},
)`
      : '';
  const hourWeekdayBlock = hourWeekdayHeatmap
    ? `#text(size: 22pt, fill: muted, font: font-secondary)[Weekday by hour]
#v(6pt)
${hourWeekdayHeatmap}`
    : '';
  const calendarHeatmap = daily.length
    ? `#calendar-heatmap(
  (
    dates: (${daily.map((day) => typstString(day.date)).join(', ')}),
    values: (${daily.map((day) => Number(day.count) || 0).join(', ')}),
  ),
  cell-size: 13pt,
  show-month-labels: true,
  show-day-labels: true,
  palette: (rgb("#2b2b2b"), rgb("${accentColorHex}")),
  theme: ${chartTheme},
)`
    : '';

  // 9. Records.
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
      topArtist ? `top: ${topArtist.name}` : '',
    ],
  ];
  const recordCards = records.map(
    ([value, label, sub]) =>
      `record-card(${typstString(value)}, ${typstString(label)}, ${typstString(sub)})`
  );

  const topArtistPortrait = topArtist
    ? `portrait(${pathArg(artistImageBy.get(topArtist.name))}, 440pt)`
    : '';

  const slides = {
    // 1. Cover
    cover: `#kicker[Story.report · Yearly wrapped]
#v(16pt)
#text(size: 32pt, fill: muted, font: font-secondary)[${escapeTypstMarkup(displayName)}]
#v(18pt)
${coverCollage}
#v(24pt)
#text(size: 156pt, weight: "bold")[${year}]
#v(0pt)
#text(size: 56pt, fill: accent)[${formatDeckNumber(plays)} plays]
#v(6pt)
#text(size: 34pt)[${listeningText} of listening${summary.listeningEstimated ? ' · estimated' : ''}]
#v(1fr)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  stat("${formatDeckNumber(summary.uniqueArtists)}", "artists"),
  stat("${formatDeckNumber(summary.uniqueAlbums)}", "albums"),
  stat("${formatDeckNumber(summary.uniqueTracks)}", "tracks"),
)`,

    // 2. Year in numbers
    summary: `#kicker[Story.report · ${year} · Year in numbers]
#v(14pt)
#slide-title[Your year, at a glance]
#v(24pt)
#grid(
  columns: (1fr, 1fr),
  column-gutter: 40pt,
  stat("${formatDeckNumber(plays)}", "plays"),
  stat(${typstString(listeningText)}, "of listening", size: 46pt),
)
#v(16pt)
#grid(
  columns: (1fr, 1fr, 1fr),
  column-gutter: 24pt,
  stat("${formatDeckNumber(summary.uniqueArtists)}", "artists"),
  stat("${formatDeckNumber(summary.uniqueAlbums)}", "albums"),
  stat("${formatDeckNumber(summary.uniqueTracks)}", "tracks"),
)
${mosaicBlock ? `#v(24pt)\n${mosaicBlock}\n` : ''}${highlightRows ? `#v(24pt)\n${highlightRows}\n` : ''}${tagChips ? `#v(22pt)\n${tagChips}\n` : ''}#v(1fr)
#text(size: 22pt, fill: muted, font: font-secondary)[${formatDeckNumber(activeDays)} active days · longest streak ${streak.days} ${streak.days === 1 ? 'day' : 'days'}]`,

    // 3. Top artists
    artists: `#kicker[Top artists]
#v(6pt)
#slide-title[Your year in voices]
#v(22pt)
${artistRows}
#v(1fr)
#text(size: 22pt, fill: muted)[Top ${Math.min(10, topArtists.length)} of ${formatDeckNumber(summary.uniqueArtists)} artists]`,

    // 4. Albums
    albums: `#kicker[Records on repeat]
#v(6pt)
#slide-title[The albums on repeat]
#v(40pt)
${albumGrid}
#v(1fr)
#text(size: 22pt, fill: muted)[Top ${Math.min(12, topAlbums.length)} of ${formatDeckNumber(summary.uniqueAlbums)} albums]`,

    // 5. Tracks
    tracks: `#kicker[Songs you wore out]
#v(6pt)
#slide-title[The tracks on repeat]
#v(20pt)
${trackRows}
#v(1fr)
#text(size: 22pt, fill: muted)[Top ${Math.min(12, topTracks.length)} of ${formatDeckNumber(summary.uniqueTracks)} tracks]`,

    // 6. Discovery
    discovery: `#kicker[Beyond your rotation]
#v(6pt)
#slide-title[What you might like next]
#v(26pt)
${discoveryBody}
#v(1fr)
#text(size: 20pt, fill: muted, font: font-secondary)[Suggestions from ListenBrainz similarity and collaborative-filtering data — not plays from this year.]`,

    // 7. Genres
    genres: `#kicker[What the year sounded like]
#v(6pt)
#slide-title[The genres you lived in]
#v(30pt)
${genreChart}
#v(36pt)
#text(size: 24pt, weight: "bold", fill: rgb("${textColor}"), font: font-secondary)[Top tags]
#v(10pt)
${tagCloud}
#v(1fr)
#text(size: 22pt, fill: muted)[Weighted by the playcount of the artists they describe]`,

    // 7. Months
    months: `#kicker[Month by month]
#v(6pt)
#slide-title[How the year unfolded]
#v(22pt)
${monthChart}
#v(14pt)
${monthExtras}
#v(1fr)
#text(size: 28pt)[Busiest month: #text(fill: accent)[${summary.busiestMonth ? `${summary.busiestMonth.label} · ${formatDeckNumber(summary.busiestMonth.count)} plays` : '—'}]]
#v(10pt)
#text(size: 28pt)[Quietest month: #text(fill: accent)[${summary.quietestMonth ? `${summary.quietestMonth.label} · ${formatDeckNumber(summary.quietestMonth.count)} plays` : '—'}]]`,

    // 8. Listening clock
    clock: `#kicker[When you listened]
#v(6pt)
#slide-title[Your listening clock]
#v(20pt)
${hourChart}
${weekdayChart}
#v(1fr)
#text(size: 24pt, fill: muted, font: font-secondary)[Every day of the year]
#v(10pt)
${calendarHeatmap}
#v(16pt)
${hourWeekdayBlock}
#v(1fr)
#text(size: 30pt)[Peak hour: #text(fill: accent)[${String(summary.hour?.hour ?? 0).padStart(2, '0')}:00]] #text(size: 24pt, fill: muted)[· favourite weekday: #text(fill: accent)[${summary.weekday?.label || '—'}]]`,

    // 9. Records
    records: `#kicker[The year in records]
#v(6pt)
#slide-title[Numbers worth posting]
#v(1fr)
#grid(
  columns: (1fr, 1fr),
  column-gutter: 44pt,
  row-gutter: 70pt,
  ${recordCards.join(',\n  ')},
)
#v(1fr)`,

    // 10. Closing
    closing: `#kicker[Until next year]
#v(24pt)
#text(size: 136pt, weight: "bold")[${year}]
#v(22pt)
#grid(
  columns: (1fr, auto, 1fr),
  [ ],
  ${topArtistPortrait},
  [ ],
)
#v(22pt)
#align(center)[
  #text(size: 24pt, fill: muted, font: font-secondary)[Your top artist]
  #linebreak()
  #text(size: 54pt, weight: "bold")[${escapeTypstMarkup(topArtist?.name || '—')}]
  #linebreak()
  #text(size: 30pt, fill: accent)[${topArtist ? `${formatDeckNumber(topArtist.playcount)} plays` : ''}]
]
#v(1fr)
#align(center)[
  #text(size: 30pt)[${formatDeckNumber(plays)} plays · ${listeningText} · ${formatDeckNumber(summary.uniqueArtists)} artists]
  #linebreak()
  #v(8pt)
  #text(size: 28pt, fill: accent)[Make ${year + 1} count too.]
  #linebreak()
  #v(14pt)
  #text(size: 22pt, fill: muted, font: font-secondary)[Generated by Story.report]
]`,
  };

  return `${preamble}
${SLIDES.map((name) => slides[name]).join('\n\n#pagebreak()\n\n')}
`;
}
