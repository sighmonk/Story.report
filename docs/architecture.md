# Story.report Architecture

## Overview

The current architecture is built around a single source of truth: the list of listens from the previous full calendar month. The generator remains the backend source of truth, while the Next.js app is a thin configuration and preview layer.

1. Fetch listens for `[from, to]` through a source adapter (`REPORT_SOURCE`).
2. Normalise them into the shared listen model and aggregate every statistic locally.
3. Make additional requests only for metadata such as artwork and tags.
4. Generate Typst.
5. Compile to PNG.
6. Optionally serve a web UI that posts overrides to the generator and streams the latest PNG.

## Data sources

All provider-specific code lives under `lib/sources/`. `createSource(name,
credentials)` returns an adapter with the same interface, so the report template
and the aggregation never know where the data came from:

```text
getUserInfo()                          -> { username, totalListens }
getListens({ from, to })               -> Listen[]
getArtistArtwork({ name, artistMbid }) -> string[]
getAlbumArtwork({ artist, name })      -> string[]
getTrackArtwork({ artist, name })      -> string[]
getTopTags(artists)                    -> [{ name, count }]
getTagPool(artists)                    -> { genres: [{ name, count }], tags: [{ name, count }] }
```

A `Listen` (`lib/listens.js`) carries the timestamp, display names plus stable
keys (`artistKey`, `albumKey`, `trackKey`). Keys prefer MusicBrainz identifiers
and fall back to the display names, so "Röyksopp" and "Röyksopp feat. Susanne
Sundfør" stay one artist when the ids are available.

`lib/aggregate.js` turns that list into scrobbles, unique counts, the top artists
(up to 10 for the mosaic), the top album and the top track. Adding a provider
means adding one file to `lib/sources/` and registering it in
`lib/sources/index.js` — no changes to aggregation or the Typst template.

`lib/sources/http.js` is the only HTTP entry point: it sends a descriptive
`User-Agent`, applies a timeout and retries `429`/`5xx` responses using
`Retry-After` or `X-RateLimit-Reset-In`.

The registry ships four providers:

- **ListenBrainz (`listenbrainz`, default)** — public reads need no key and no
  account beyond the username. A month is paged from
  `/1/user/{user}/listens` (1000 per request, backwards on `max_ts`, which cannot
  be combined with `min_ts`); `/1/user/{user}/listen-count` supplies the lifetime
  total. Every aggregate is computed from the listens in `[from, to]`.
  - artwork: `mbid_mapping.caa_release_mbid` → Cover Art Archive
    (`/release/{mbid}/front-250`), then Deezer album search, then a Deezer artist
    picture for the mosaic;
  - tags: MusicBrainz user tags are kept only when they name a real genre. The
    vocabulary is a committed snapshot of `/ws/2/genre/all`
    (`lib/sources/musicbrainz-genres.json`), so free-form tags such as "warp" or
    "the lost generation" never reach the cloud. Artists are resolved in batches
    of four names per search request (a "A feat. B" credit gets a second pass with
    "A"), cached per artist for 30 days. Requests are limited to one per second;
    repeated `429`/`5xx` put MusicBrainz on cooldown for the rest of the render;
  - genre breadth: up to 24 top artists feed the cloud (the mosaic still uses at
    most 10) and Apple's catalogue (`/search?term=…&entity=musicArtist`) returns a
    `primaryGenreName` for the top 10, covering the many acts MusicBrainz has no
    genres for. Both providers are canonicalised (`Hip-Hop/Rap` → `hip hop`,
    `R&B/Soul` → `r and b`) so one genre is one word. An artist's plays are split
    across its tags by vote share, `artistPlaycount × tagVotes / sum of the
    artist's tag weights` (`lib/sources/tag-weights.js`): MusicBrainz counts votes
    (Jamiroquai is `acid jazz 11`, `funk 6`, `disco 1`), Apple and Deezer count as
    one vote, and the tags of one artist add up to its playcount instead of each
    carrying the full count;
  - tag fallback: when MusicBrainz and Apple both yield nothing, Deezer genres
    fill the word cloud — `/search/artist` → `/artist/{id}/albums` → `genre_id`
    mapped through the cached `/genre` list;
  - album and track tags: `/stats` asks for the tags of the top five releases and
    recordings of the range with `/ws/2/release/{mbid}?inc=tags` and
    `/ws/2/recording/{mbid}?inc=tags`. The MBID comes from the listens themselves
    (an entity without one is skipped, never searched for), the answer is cached
    for 30 days, and the ranking is recomputed from the cached tags with the same
    `combineTagWeights` weighting as the artists;
  - with no tag data at all the word cloud section is hidden rather than showing
    a placeholder;
  - `duration_ms` is optional and only used when the submitting client sent it.
- **Last.fm (`lastfm`, legacy)** — reads require an API key owned by a Last.fm
  Pro subscriber. Since 1 December 2026 a blocked read answers HTTP 403 with
  error code 33, which the adapter turns into an actionable message.
- **Libre.fm (`librefm`)** — the federated scrobbler speaks the AudioScrobbler
  2.0 API, so `lib/sources/audioscrobbler.js` serves both Last.fm and Libre.fm;
  only the base URL (`https://libre.fm/2.0`) and the credential rule differ.
  Libre.fm needs no key. It publishes no artwork, so the adapter falls back to
  Deezer's public search for artist pictures and covers. One artist without tags
  no longer empties the cloud: the per-artist lookup fails soft, and Libre.fm's
  `{"error":{"#text":…,"code":"6"}}` shape is read like Last.fm's flat error.
- **Spotify export (`spotify-import`)** — Spotify has no API for full history, so
  the visitor requests *Extended streaming history* and picks the ZIP. The
  browser unpacks it (`fflate`), keeps plays of 30 seconds or more, drops podcast
  episodes and uploads one compact history (`[listenedAt, artist, album, track,
  msPlayed]`) to `POST /api/spotify-import`, gzipped with `CompressionStream`.
  The server stores it as `generated/runs/<runId>/listens/spotify.json.gz` and
  the adapter (`lib/sources/spotify-import.js`) filters the requested window, so
  a month, a year and the wrapped deck read the same upload with no provider
  call. Artwork comes from Deezer, tags from MusicBrainz by name (batched, one
  request per second, 30-day cache). `IMPORT_MAX_BYTES` caps the compressed
  upload (16 MB by default), `SPOTIFY_MAX_LISTENS` the play count (300 000). An
  import is private to one browser, so `/api/stats` keeps only the run-scoped
  cache for it.

Rate limits are respected through `lib/sources/http.js` (retries on `429`/`5xx`
using `Retry-After` or `X-RateLimit-Reset-In`) and the MusicBrainz 1 req/s
throttle. Cache files hold public metadata only and live under
`REPORT_CACHE_DIR` (default `.cache/`), never in an HTTP-served directory.

## Web layer

The Next.js app in `web/` uses the App Router exclusively — there is no
`pages/` directory. Pages live in `web/app`, API handlers are `route.js` files
under `web/app/api`, and the generator UI is a single `'use client'` component
(`web/components/Generator.jsx`) imported by `web/app/app/page.jsx`. The UI only
posts overrides to `/api/generate` and streams the PNG back from
`/api/report-image`; all report logic stays in `index.js`. UI icons come from
`web/components/icons.jsx`: hand-written 24×24 SVG glyphs that inherit
`currentColor` and are sized in `em`, so there is no icon font or sprite sheet and
status messages are icon + text rather than emoji.

`web/app/layout.jsx` owns the metadata for every route: `metadataBase` comes from
`web/lib/site-url.js`, and the relative `alternates.canonical: './'` /
`openGraph.url: './'` resolve per page, so each public route advertises its own
absolute canonical and `og:url`. `web/app/robots.js` allows the public pages,
disallows `/api/` and points at `web/app/sitemap.js`, which lists the six public
routes under the same origin.

### Statistics page

`/stats` is the third peer module, next to `/app` (monthly story) and `/wrapped`
(yearly deck): a standalone App Router page (`web/app/stats/page.jsx`, with
`stats.module.css` next to it) that needs no report from the generator. It has
its own client parts — `StatsPeriodPicker.jsx` for the month tiles, whole-year
select and custom range, and `StatsAccountForm.jsx` for the account — and
validates the visitor's own ListenBrainz or Last.fm account exactly like the
other two modules; it never falls back to server credentials. The account itself
comes from the shared `sr_account_v1` entry (`web/lib/account.js`), so opening
`/stats` after `/app` prefills the same source and username.

A period renders from one of two sources, both read through `web/lib/storage.js`:

- the report cached for this browser (`report.json` of the `sr_run` run), which
  keeps a freshly rendered month one click away, or
- a period fetched by the stats module itself, stored under
  `generated/runs/<runId>/stats/<from>_<to>.json` so the `sr_run` cookie stays
  the only access control.

With neither, the page answers 200 with an explicit empty state and the account
form — it never invents numbers.

The page is reached from two places: the generator preview panel renders a
**Statistics** link (the `Chart` glyph from `web/components/icons.jsx`) next to
the share actions once a report image exists, and the landing page links to it
from the top bar and the "What actually lands in the image" section. Both point
at `/stats` on the generator origin, which `NEXT_PUBLIC_APP_URL` resolves for the
split Cloudflare Pages deployment.

`web/lib/stats.js` derives the view model from the same `listens` array the
report was built from: totals, listening time (known `durationMs` plus 3.5 min
for every listen without one), top artists/albums/tracks with their share of the
total, a dense zero-filled plays-per-day array for `monthRange`, 24 hour buckets
and 7 weekday buckets in local time, and weighted tags from `topTags`. Artist
grouping merges by display name like `lib/aggregate.js`, so the counts match the
story image. The charts are hand-rolled CSS/SVG — no chart library — and every

Every top row carries up to two outbound links, built by the pure
`web/lib/music-links.js` with no network call: Deezer — the exact artist, album
or track page when an adapter id is available, otherwise a search URL that still
plays — plus the MusicBrainz release/recording/artist page when the listen
carried an MBID, falling back to the Last.fm name page otherwise. The source in
the header links to the listener's public ListenBrainz or Last.fm profile. Links
are resolved while rendering, so a cached stats entry gets them without being
invalidated. The charts are hand-rolled CSS/SVG — no chart library — and every
figure has an accessible name plus the values as text. A top-5 donut, squarified
artist and album treemaps whose tiles carry the row's artwork under a dark scrim
(light labels, colour tiles only when an artist or album has no image), a
previous-vs-current dumbbell, a 10×10 active-days
waffle and per-row spark bars sit alongside the existing heatmaps and bar
charts. Both treemaps size every tile against all plays in the range and fold
the rows outside the top list into one neutral `Other artists` / `Other albums`
tile, so the shares add up to the whole catalogue instead of to the drawn rows.
A `'use client'` wrapper (`web/components/TreemapZoom.jsx`, arithmetic in
`web/lib/treemap-zoom.js`) zooms a treemap in place with the wheel around the
pointer, pans by dragging, and offers `+`, `−`, `Reset` and keyboard
(`+`/`−`/`0`, arrows) — the same component serves the card and the expand dialog,
and only the CSS transform changes, so the percentage layout and the artwork stay
untouched.
The plays-per-day calendar is drawn GitHub-contributions style:
`buildHeatmapWeeks()` buckets the dense series into one column per Monday-first
week with month labels across the top and weekday initials down the left, so a
year fills the card width as a short strip instead of a 53-row column, while a
short range stays a compact block.

The monthly report draws its tag cloud with primaviz 0.12.1's `word-cloud`
(`@preview/primaviz`): a spiral placement where the heaviest tags are largest and
in the accent colour, the rarest at 28% of the accent's lightness with the
chroma damped to a 0.03 floor from `buildCloudPalette()`, and the whole cloud
shrinks until every requested tag fits. Every colour is clamped to 3.05:1
against the page in the same hue, so primaviz' `legible()` never lifts a rare
word into a second colour (`Text Color Mode` is unrelated). `container-inset:
0pt`, `height: auto` and a 28–92pt range make the cloud fill the full content
width: the fit grows the words until the spiral reaches both edges, so the left
and right margins come out even instead of leaving a gap on the right (the
wrapped genres slide passes a fixed height and a wider 30–110pt range instead).
The **Top tags** label is a line of its own above the cloud; the negative gap under
it only takes back the empty descent half of the label's line box, so the cloud
container starts below the glyphs and the descender of the `g` stays visible.
The cloud is wrapped in a Typst
`block(…, clip: true)`: without that wrapper a report with more than about ten
tags pushed the cloud onto a second page, which `--pages 1` then dropped (an
empty cloud).

The cloud reads the genre ranking plus the non-genre tags by default.
`getTagPool()` on the adapters returns both (MusicBrainz user tags for
ListenBrainz; Last.fm has no genre vocabulary, so its artist tags are the pool),
stored as `topTagsExtra` in `report.json`. The sidebar's **Also include tags**
switch (checked by default) merges them with `mergeCloudTags()`; unticking it or
setting `REPORT_WORDCLOUD_INCLUDE_TAGS=false` keeps genres only. `/stats`, the
wrapped deck and the genre bars keep reading `topTags` (genres only). `/stats`
lists that ranking as explicit rows — rank, tag, a weight bar and the count —
because the HTML cloud was harder to read than a plain ordered list and the
report already carries the visual version. Every tag name on `/stats` (the
ranking and the genre bars) links to its MusicBrainz tag page.

**Period picker.** The page reads `?from=YYYY-MM-DD&to=YYYY-MM-DD`
through `web/lib/stats-period.js`; the client `web/components/StatsPeriodPicker.jsx`
reuses the generator's month tiles (last twelve complete months), a whole-year
select and a custom range form, and pushes the selection into the URL so a view
can be bookmarked and shared. A dot marks a month already fetched or rendered in
this browser. The view model reports local calendar dates (`localDayKey`) so the
URL range compares equal to a cached range in every timezone.

**Fetching a period (`POST /api/stats`, `GET /api/stats`).** When the requested
range is not in the run-scoped cache, `web/components/StatsAccountForm.jsx`
validates the visitor's own account (ListenBrainz username or Last.fm Pro key)
and posts `{from,to,source,username,apiKey}`. `web/lib/stats-fetch.js` enforces a
400-day cap, no reversed or future range, and builds the equal-length previous
range. `web/lib/stats-period.js` classifies the range as `month`, `months`,
`year`, `year-to-date` or `custom`; the Whole year select offers the last five
complete years plus the current year up to today (`YYYY (so far)`, or plain
`YYYY` on 31 December), and a `year-to-date` range gets the same yearly view with
only the months that have happened. The route reads listens through the normal
`lib/sources/` adapters,
aggregates them with `lib/aggregate.js`, asks the adapter for tags
(`getTopTags` / `getArtistTags`), and builds the view with `buildStatsView()`.
`GET` accepts the same fields in the query string for a bookmarkable fetch, but
is refused when Turnstile is enabled (a link cannot carry a token); the form uses
`POST` and passes the token. Known provider failures map to 404 (unknown user),
429 (rate limit, with `Retry-After`) or 502, and never fall back to server
credentials.

The computed entry — view model, year summary, comparison, genre evolution and
new artists, but no listen array or API key — is cached twice:

- `generated/stats/<sha256>.json`, keyed by source + username + range, with a
  six-hour TTL and a file cap; `web/lib/stats-cache.js` owns the sweep.
- `generated/runs/<runId>/stats/<from>_<to>.json`, so the `/stats` page can read
  the caller's own range through `web/lib/storage.js` without the account, and
  the `sr_run` cookie remains the only access control.

Both copies are versioned by `STATS_CACHE_VERSION`: the shared cache folds it
into the key and checks it on read, and `storage.readStats()` rejects any
per-run file whose `version` does not match, while `writeStats()` stamps it.
Bumping the version therefore retires an entry written by an older build and
the page falls back to the fetch notice instead of rendering its old ranking.
The Genres and tags card also sorts its rows through `sortTags()`, so even a
hand-edited entry cannot put the heaviest tag in the middle.

A cached period renders from disk with no network call. A cold year fetch can
take a while (ListenBrainz paging plus the MusicBrainz 1 req/s genre lookup), so
the form shows progress and the shared render queue is not involved: the status
line ticks an elapsed clock (`Fetching … · 0:42`) and a hint advances through
honest, time-based stages (paging the provider, resolving genres at one request
per second, still working). The stages are elapsed-time hints, not server
events — `/api/stats` answers once, so no percentage is invented — and both stop
when the request settles (`web/lib/fetch-progress.js`). The listen
cap (`STATS_MAX_LISTENS`, 100k) marks the entry `truncated` instead of silently
dropping data.

The whole request also runs under a wall-clock budget (`STATS_TIMEOUT_MS`,
default 60 s): when it expires the route aborts the listen pagination through the
`AbortSignal` the adapters pass to `lib/sources/http.js` and answers `504` with a
readable message instead of holding the connection. A client that goes away
aborts the same signal and answers `499`.

**Monthly and yearly views.** `buildStatsView()` adds cumulative plays, a dense
hour×weekday matrix, best/worst day, top-5 concentration, month buckets with
listening time and the busiest ISO week. A whole-year range also carries the
`lib/wrapped.js` summary (12-month trend, heatmap, streaks, peaks), a monthly
genre-evolution table built from the adapters' per-artist tags, artists that do
not appear in the previous year, and a comparison of scrobbles, artists, albums,
tracks, listening time and active days against the previous equal-length range.
Every chart has an accessible name and its values are also available as text
(the day list, month values, comparison cards and tables).

Each chart card also carries an **Expand** control (`web/components/ChartZoom.jsx`).
The enlarged chart is rendered by the server component and handed to the client
wrapper as a prop, so the wrapper adds only the overlay behaviour — a `<dialog>`
with Escape, backdrop click, a close button, scroll lock and focus moved in and
back to the trigger — and the page still renders every chart without JavaScript.
The dialog is portaled to `document.body` and the trigger stops its click from
reaching the card's `<summary>`, so the zoom opens without toggling the card and
still works while the card is collapsed.
The large view shows more than the card: all genre and tag rows, twelve treemap
tiles, y-axis ticks on the cumulative line and the open values list. Bar rows,
genre/tag rows, treemap tiles and donut legend entries open the shared
`web/components/Tooltip.jsx` bubble with the exact value; the SVG parts and the
dense heatmap and hour-by-weekday cells carry a `<title>` instead, because one
client component per cell would cost more than it explains. The header and the
footer repeat the landing page navigation (`Home`, `Create report`, `Yearly
wrapped`), so `/stats` is not a dead end.

Every analytics chart card and the three top tables is a native
`<details open>` built by `CollapsibleCard`, with the title, note and Expand
control inside the `<summary>`, a CSS chevron that rotates on `[open]` and a
focus ring for keyboard users. Everything starts expanded, so the page looks
unchanged until a reader collapses a card, and the disclosure needs no client
JavaScript; the summary tiles, artist map, how-connected, year, discovery and
comparison cards stay open. The chart and table grids align their items to the
start, so a collapsed card shrinks to its summary instead of keeping the tallest
height in the row; the summary tiles keep stretching, because they cannot be
collapsed and equal heights read as one row.

**Album genres and track tags.** The stats route also asks the adapter for the
tags of the range's top five releases and recordings (`getAlbumTags` /
`getTrackTags`), keeps genres for the album ranking and every non-noise tag for
the tracks, and combines them with `combineTagWeights`, which splits each
entity's plays across its tags by vote share: a tag recurring across the top
items outweighs a stray one, and the values stay comparable between releases
whose tags all carry one vote. A source without the methods (Last.fm), a failed
lookup or an entity without an MBID leaves just the artist ranking — the two
extra cards simply do not render.

**Artist map and listening coherence.** `/api/stats` already resolves per-artist genres
(`source.getArtistTags`) for the genre-evolution table; the same tags feed
`lib/artist-similarity.js`, which is pure and deterministic: one tag vector per top artist (tag
weight × the artist's share of the selected plays), cosine similarity for the edges (Jaccard kept
as the secondary value), classical MDS over `1 - cosine` (double-centred squared distances, power
iteration with a fixed iteration count and a fixed seed, sign-stabilised so the drawing never
flips) for the coordinates, connected components at a 0.45 cosine threshold for the clusters, and
the dominant genre pair as each cluster's label. An artist whose similarity stays under the
threshold but who shares a genre with another mapped artist gets one attachment edge to that
artist (`attachGenreSingletons`), so a sparse artist joins its closest scene instead of becoming a
one-artist cluster; only an artist that shares no genre with anybody stays isolated, labelled
`<artist> · no shared genre`. An artist with no genre data is left out of the map entirely, and a
degenerate matrix falls back to a circle, so the same range always draws the same picture. The page
renders it from the cached stats entry — a monthly `report.json` carries no per-artist tags, so that
path shows a note instead — with the expand dialog, a `<title>` per node and edge, a legend whose
artist chips carry tooltips, and a visually hidden table of cluster → artists.

`buildCoherence` walks the listens ordered by time and looks only at neighbouring plays by different
artists (both present in the map): the mean cosine is the transition similarity, the share of those
transitions that stay inside one cluster is the cluster share, and the play-weighted tag weights give
the dominant genre and the Shannon entropy. The thresholds behind `Cohesive`, `Mixed` and
`Genre-hopping` live in the module. Cluster membership includes the genre attachments above, so two
artists that share one genre count as the same scene even when their cosine is under the edge
threshold. Nothing crosses a period boundary, so the numbers describe this range's own listening
only.

**Exports.** `web/app/api/stats-export/route.js` serves CSV tables
(`topArtists`, `topAlbums`, `topTracks`, `perDay`, `months`) and SVG charts
(`hours`, `weekdays`, `months`, `cumulative`) from the run-scoped cache, falling
back to `report.json` for the monthly view. `web/components/StatsExport.jsx`
downloads them, converts an SVG to PNG on a canvas (no new dependency) and copies
the bookmarkable `?from&to` link. The link identifies the period, not the
account; a recipient with their own account fetches it from the form.

### Yearly wrapped deck

`REPORT_PERIOD=year` (with `REPORT_YEAR`) switches `index.js` from the monthly
story to the yearly deck. It fetches one whole local year of listens, summarises
them with `lib/wrapped.js` (monthly plays, listening time and different-artist /
different-album series, per-day series, busiest/quietest month, busiest day and
week, streak, weekday/hour peaks and strips, top-5 concentration, estimated
listening time) plus the shared `lib/aggregate.js`, and renders twelve 1080×1920
Typst pages from the same typography, colours and helpers as the monthly report:

1. **Cover** — a 2×2 collage of the top four artist portraits, the year, plays
   and listening time.
2. **Year in numbers** — a standalone summary: plays and listening time, unique
   artists/albums/tracks, an eight-portrait mosaic, the top artist, album and
   track, a day-by-day heatmap of the whole year and the active-day/streak
   footer.
3. **Monthly summary** — the default monthly report rendered for the whole year
   through the shared body (`lib/monthly-template.js`): header, big play count,
   counts, mosaic, top items with artwork, word cloud and footer.
4. **Top artists** — ten rows with portraits, play counts and share, above a
   waffle chart where one square is 1% of the year's plays, so the accent area
   visualises the share the list states.
5. **Top albums** — a 3×4 grid of album covers with captions.
6. **Top tracks** — twelve rows with the album cover as a thumbnail.
7. **Discovery** — up to three suggestions (artist, album, track) under a
   "not plays from this year" disclaimer, plus a panel with the year's numbers
   and top tags, or an honest empty state.
8. **Genres** — a primaviz horizontal bar chart with accent fading per rank plus
   the monthly report's primaviz tag cloud, drawn large enough to fill the slide.
9. **Months** — a primaviz plays bar chart with the busiest month in the accent,
   and two smaller series underneath: different albums and different artists per
   month, with the busiest/quietest month.
10. **Listening clock** — centred primaviz hour and Monday-first weekday bar
    charts with the peak bar in the accent, and the weekday × hour heatmap.
11. **Records** — busiest day and week, longest streak, active days, top-5
    share, plays per active day, listening time and artist count, plus a panel
    with the most played artist.
12. **Closing card** — a standalone summary with the top artist's portrait.

Every slide is an explicit `#page`, which lets the monthly-style slide reuse the
monthly report's own margins while the rest of the deck keeps its wider ones, and
ends with a "Generated by Story.report" footer.

The deck string itself is built by `lib/wrapped-template.js` (`buildWrappedTypst`),
a pure module that takes fonts, colours, the listening-time unit and a tag-cloud
callback. `WRAPPED_SLIDE_COUNT` is the length of its slide list, so the compiler
check and the web UI labels share one source of truth. `npm run wrapped:fixture`
renders a synthetic year with long artist, album and track names plus a 30-tag
cloud through the same module and fails when any slide spills onto a second page.
Every long free-form label on a slide goes through `truncateDeckLabel` (at most
two lines at the slide's type size), the year-in-numbers highlight rows stack the
name above its meta, and the monthly-style slide draws its tag cloud at a fixed
height and its mosaic as fixed square cells, so a long name or a portrait
artwork cannot grow a page. The monthly body lives in `lib/monthly-template.js`
(`buildMonthlyStoryBody`, `generateArtistMosaic`) and is called by both
`index.js` and the deck, so the monthly layout cannot drift between the two.

Artwork resolution follows the report policy: artist portraits come from the
listens' own `artworkUrl` first and the provider second; album covers use the
release artwork carried by the listens (then `getAlbumArtwork`); track thumbnails
reuse the cover of the album the track was played from. A missing image falls
back to the artist portrait and finally to a plain tile, so a provider failure
never breaks a deck.

`report.json` in the deck directory is a cache keyed by a `deckVersion`: a file
written by an older template is ignored and refetched once, so the new fields
always exist. Typst compiles the pages to `report.pdf` and one `slide-N.png` per
page with the `slide-{p}.png` pattern; the render fails if the document has more
pages than the deck has slides, which catches a slide that overflows.

`/wrapped` and `/api/wrapped` expose the deck: the POST validates the account,
the year, an optional `accent` (`#rrggbb`) and optional Turnstile token, runs
`index.js` through the same render queue and returns the slide count.
`/api/wrapped-file` serves the caller's own `slide-N.png`, `report.pdf` and the
allowlisted `assets/<file>` artwork, whitelisted by name and scoped to the
`sr_run` cookie. The page labels each slide, offers **Download all** as one ZIP
from `/api/wrapped-zip` (the PDF and every PNG, written by the pure stored-entry
writer in `web/lib/zip.js`; PNGs are already compressed, so there is no
dependency and nothing to deflate), an **Open in Stats** link
to the deck's own year (`/stats?from=<year>-01-01&to=<year>-12-31`, or up to
today for the current year; the range is computed on the server by
`statsRangeForYear()`), keeps the deck scoped to the year in the URL and opens
any slide in a full-size gallery dialog with previous/next buttons and the
keyboard arrows (`web/components/SlideGallery.jsx`, index arithmetic in
`web/lib/gallery.js`).

The deck's accent defaults to the expressive gold in
`config.colors.wrappedAccent` (`#f2b544`) — the monthly report keeps its cyan —
and the form starts from that value, remembers a chosen accent in
`sr_wrapped_accent_v1` and sends it as `accent` with the next render. Its three
presets (top artist, top album, top track) fetch that year's own artwork through
`/api/wrapped-file?name=assets/…`, hand the blob to
`web/lib/palette-image.js` (the same median-cut extraction the generator uses)
and set the accent from the result; changing only the accent re-renders the deck
from the cached `wrapped/<year>/report.json`.

The artefact directory is `generated/wrapped/<year>/` for the CLI and
`generated/runs/<runId>/wrapped/<year>/` for the web UI, so a deck shares the
per-browser run id (and the retention sweep and disk budget) with the monthly
report.

### Discovery suggestions

`/stats` shows a **Beyond your rotation** card and the deck has a matching
slide, both filled by `lib/discovery.js`. Up to three slots resolve
independently, in this order:

- **Artist** — a similar artist the listener barely played: outside the range's
  top 20 (matched by name and MBID) and below `max(3, ceil(2% of the range's
  plays))`, zero plays first, then the highest ListenBrainz similarity.
- **Album** — a release by a top artist (or by the suggested artist) that does
  not appear in the range, from Deezer's artist albums, skipping live, remix,
  compilation and deluxe releases.
- **Track** — a recording absent from the range (MBID first, then normalised
  artist + title), from the user's collaborative-filtering recommendations with
  ListenBrainz radio as the fallback.

The adapter methods (`getSimilarArtists`, `getArtistAlbums`,
`getRecommendedTracks`, `getRadioRecordings`, `getRecordingMetadata`) are
optional, public and token-free. Every lookup is cached for 30 days in
`REPORT_CACHE_DIR`, capped to five seed MBIDs and one short attempt, and a
failing slot is dropped instead of failing the page or the render. A source
without the methods — Last.fm — hides the whole block. The copy says the
suggestions come from similarity and collaborative filtering, and they never
feed the report's totals or mix all-time counts into the range metrics.

### Landing page hosting

The landing page is static, so `npm run landing:export` extracts the prerendered
`/` page from `web/.next` into `web-landing/dist` for Cloudflare Pages. The
bundle has no server runtime; `NEXT_PUBLIC_APP_URL` points its buttons at the
generator that stays behind the tunnel. See
[cloudflare-tunnel.md](./cloudflare-tunnel.md#split-landing-page-on-cloudflare-pages-app-on-the-tunnel).

The landing page's interactive colour demo (`web/components/ArtworkDemo.jsx`)
uses the manifest in `web/lib/showcase-demo.js`: three real months, each with
three albums, and the background/accent pair `web/lib/palette.js` extracts from
that album's cover — the same median-cut the generator runs when it tints a
report from artwork. `scripts/showcase/build.mjs --assets` imports the same
manifest, resolves each cover (the month report's own artwork, Cover Art
Archive, then Deezer), stops when a recomputed palette no longer matches the
manifest, and writes the nine `demo-*.webp` renders plus nine cover swatches, so
the page can never reference a missing file. Changing a swatch only cross-fades
pre-rendered images; no canvas or client-side report render is involved, and
`prefers-reduced-motion` swaps instantly.

## Project Structure

```text
story-report/
├── index.js                 # CLI entrypoint + report generator
├── config.js                # report defaults
├── lib/
│  ├── aggregate.js          # provider-agnostic aggregation
│  ├── listens.js            # normalised listen model
│  └── sources/
│     ├── index.js           # createSource() registry
│     ├── http.js            # shared retrying HTTP helper
│     ├── cache.js           # on-disk cache for public metadata
│     ├── listenbrainz.js    # ListenBrainz adapter (default)
│     └── lastfm.js          # Last.fm adapter (legacy)
├── Dockerfile
├── README.md
├── AGENTS.md
├── docs/                    # documentation
├── scripts/
│  ├── fetch-fonts.js        # downloads bundled Google Fonts into fonts/
│  └── export-landing.js     # static landing bundle for Cloudflare Pages
├── fonts/                   # bundled TTFs (git-ignored)
├── web-landing/dist/        # generated static landing (git-ignored)
├── web/
│  ├── app/                  # App Router (all pages and API routes)
│  │  ├── page.jsx           # landing page at /
│  │  ├── app/page.jsx       # generator at /app (renders <Generator />)
│  │  ├── stats/page.jsx     # statistics module (cached report or fetched period)
│  │  └── api/               # route handlers
│  │     ├── generate/route.js       # spawns index.js through the render queue
│  │     ├── validate/route.js       # validates Last.fm credentials
│  │     ├── fonts/route.js          # lists fonts Typst can render
│  │     ├── fetch-fonts/route.js    # triggers the Google Fonts download
│  │     ├── health/route.js
│  │     ├── report-image/route.js
│  │     ├── report-assets/route.js
│  │     └── report-images/route.js
│  ├── components/           # shared UI (Generator, MonthPicker, ColorField, RenderProgress, icons.jsx)
│  ├── public/               # static assets
│  ├── package.json
│  └── lib/
│     ├── account.js         # validated sr_account_v1 (source + per-source username)
│     ├── palette.js         # median-cut color extraction for image presets
│     ├── generate.js        # cache-vs-force decision for /api/generate
│     ├── generate-response.js # interprets ok / superseded / error responses
│     ├── generator-form.js  # Enter-to-check predicate for the account fields
│     ├── layout.js          # validated sr_layout_v1 (last look per period)
│     ├── months.js          # month tiles and whole-month ranges
│     ├── render-phase.js    # render phase machine, elapsed time, queue hints
│     ├── report-image.js    # resolves only when the rendered PNG loads
│     ├── render-queue.js    # FIFO render queue with concurrency and timeout
│     ├── retention.js       # sweeps expired generated/runs/<runId>/ dirs
│     ├── runs.js            # sr_run cookie <-> generated/runs/<runId>/
│     ├── storage.js         # resolves run artefacts by run id (local driver)
│     ├── stats.js           # pure statistics view model for /stats
│     └── share.js           # share payload/text: native share, X intent
└── generated/
   ├── report.typ
   ├── report.png
   └── assets/
```

## Key functions in index.js

- getDateRange
  - Returns date range from REPORT_OVERRIDES if provided, otherwise uses previous full calendar month.
  - Custom dates override the default month calculation.
- fetchAndCacheReport
  - Asks the source adapter for listens in `[from, to]`, aggregates them, fetches tags and artwork and writes `report.json`.
  - Artwork chains prefer artwork carried by the listens themselves, then provider metadata, then the placeholder.
- aggregateListeningData (lib/aggregate.js)
  - computes scrobbles, unique counts, and top artist/album/track from the normalised listens.
- downloadImage
  - downloads an image from a list of URLs, detects the format from magic bytes, and stores it in generated/assets.
- generateTypstTemplate
  - renders the report as Typst with conditional module rendering.
- generateArtistMosaic
  - creates dynamic grid layout for top artists (2-5 columns based on count).
- getTextColor / getColorLuminance
  - adaptive text color calculation based on background brightness.
- compileTypstToPng
  - compiles generated/report.typ into one `report-<n>.png` per page and copies
    page 1 to generated/report.png; returns the page count.

## More than one page

The report is no longer pinned to a single 1080×1920 sheet. Nothing is shrunk to
fit: the mosaic keeps the count the visitor picked and the top-item artwork keeps
its 144 pt width however many insight modules are on. Typst breaks the body
between blocks, so whatever does not fit lands on the next page.

Every optional module (insight cards, hour/weekday strips, genre bars) and the
tag cloud with its **Top tags** label are wrapped in
`#block(breakable: false, above: 0pt, below: 0pt)`, so a page break can never
leave a label on one page and its chart on the next.

The date range, the display name and `Generated by Story.report` are Typst page
`header`/`footer` furniture instead of body content, which repeats them on every
page. Page 1 keeps the header it always had inside the body (the 108 pt number
overlaps it), so the header is drawn from page 2 on; the footer is drawn on every
page and carries the visitor's `REPORT_FOOTER_TEXT` line underneath the
attribution (once, even when that line is the same text).

`web/lib/storage.js` lists the pages of a run, `/api/report-image?page=N` serves
one of them (404 outside the range, `X-Report-Pages` carries the count), and
`/api/generate` answers with `pages`. The preview pages through them with the
arrows, the `1 / N` indicator and the arrow keys, and Copy/Download/Share act on
the page in view; a multi-page download is named `story-report-<date>-p<n>.png`.

## Image fallback logic

Artwork comes from the listens themselves first (the release the user played),
then from provider metadata:

- artist: top artist's listen artwork -> artist image -> album image -> track image
- album: album's listen artwork -> album image -> artist image -> track image
- track: track's listen artwork -> track image -> track album -> track artist -> artist image

## Why it works this way

- all numbers come from one consistent time range,
- lower risk of mixing monthly data with all-time data,
- easier to extend with more report sections later.
- **Typst** - CLI tool for PDF/PNG generation (REQUIRED)
- **Node.js** - Runtime (v18+ recommended)
- **Next.js** - Optional web UI runtime in `web/`

### Operating Systems
- ✅ Windows
- ✅ macOS
- ✅ Linux

## Future Enhancement Ideas

The product roadmap lives in [roadmap.md](./roadmap.md) and in the repository
issues labelled `roadmap`. The statistics module, the yearly wrapped deck and
social sharing have shipped and are documented above; what is still ahead are
additional providers (Libre.fm, Maloja) and heavier multi-month aggregation.

## Debugging

### Enable Verbose Logging
Modify `index.js` to add console logs:
```javascript
console.log('DEBUG: API Response', response.data);
```

### Test API Connection
```bash
# ListenBrainz needs no key
curl "https://api.listenbrainz.org/1/user/USERNAME/listens?count=1"

# Legacy Last.fm (requires a Last.fm Pro API key)
curl "https://ws.audioscrobbler.com/2.0/?method=user.getInfo&user=USERNAME&api_key=API_KEY&format=json"
```

### Test Typst Installation
```bash
typst --version
typst compile template.typ.example out.png
```

## Environment Variables

### Core
- `REPORT_SOURCE` - Data source adapter: `listenbrainz` (default) or `lastfm`
- `LISTENBRAINZ_USERNAME` - ListenBrainz username (default source)
- `LASTFM_API_KEY` - Last.fm API key (legacy source, requires Last.fm Pro)
- `LASTFM_USERNAME` - Last.fm username (legacy source)

### Report Overrides (used by web UI)
- `REPORT_FONT` - Primary font family (e.g., 'Segoe UI', 'mono', 'serif')
- `REPORT_FONT_SECONDARY` - Secondary font for labels/captions (falls back to the primary when empty)
- `REPORT_BG` - Background color hex (e.g., '#0f0f0f')
- `REPORT_ACCENT` - Accent color hex (e.g., '#e8d5a3')
- `REPORT_FOOTER_TEXT` - Custom footer text
- `REPORT_DISPLAY_NAME` - Label shown in the report header instead of the Last.fm username
- `REPORT_DATE_FROM` - Start date for custom range (ISO format: YYYY-MM-DD, local time)
- `REPORT_DATE_TO` - End date for custom range (ISO format: YYYY-MM-DD)
- `REPORT_MOSAIC_ARTIST_COUNT` - Number of artists in mosaic (2-10, default: 10)
- `REPORT_WORDCLOUD_TAG_COUNT` - Words drawn in the tag cloud (1-30, default: 30)
- `REPORT_ENABLE_MOSAIC` - Enable/disable top artists mosaic (default: true)
- `REPORT_ENABLE_STATISTICS` - Enable/disable statistics module (default: true)
- `REPORT_ENABLE_TOP_ITEMS` - Enable/disable top items section (default: true)
- `REPORT_ENABLE_WORDCLOUD` - Enable/disable word cloud (default: true)
- `REPORT_ENABLE_BUSIEST_DAY` - Busiest/quietest day cards (default: false)
- `REPORT_ENABLE_RHYTHM` - Plays-by-hour strip (default: false)
- `REPORT_ENABLE_WEEKDAY` - Plays-by-weekday strip (default: false)
- `REPORT_ENABLE_STREAK` - Longest streak card (default: false)
- `REPORT_ENABLE_GENRE_BARS` - Top genres as bars; replaces the cloud (default: false)
- `REPORT_ENABLE_CONCENTRATION` - Share of plays held by the top 5 artists (default: false)

The optional modules share rows so a report with a couple of them still fits one
page: the three insight cards share one row, the hour and weekday strips share
one row, and genre bars replace the tag cloud instead of stacking below it.
Nothing is shrunk any more — a report whose modules do not fit flows to a second
1080×1920 page instead of losing content. Supporting text keeps a readable
floor: insight-card labels
are 22 pt and their values 20 pt, strip labels 18 pt (fewer labels rather than
smaller ones), and genre names/counts 22/20 pt. Each aggregate is computed once
in `lib/rhythm.js`, stored in `report.json`, and reused by `/stats`.
- `REPORT_TEXT_COLOR_MODE` - Text color mode: 'auto' (default), 'light', 'dark'
- `REPORT_TIME_UNITS` - Listening-time unit: 'auto' (default, days + hours), 'hours', 'minutes'
- `REPORT_USERNAME` / `REPORT_API_KEY` - Credentials used for a single run. The
  web UI sets them from the form; the CLI falls back to the `.env` values.
- `REPORT_LASTFM_USERNAME` / `REPORT_LASTFM_API_KEY` - Deprecated aliases of the
  two variables above.
- `REPORT_FONTS_DIR` - Bundled fonts directory passed to Typst via `--font-path` (default: `<repo>/fonts`)
- `REPORT_CACHE_DIR` - Cache for public metadata (Deezer pictures, MusicBrainz tags; default: `<repo>/.cache`)
- `REPORT_OUTPUT_DIR` - Where a run writes `report.png`, `report.json`,
  `report.typ` and `assets/` (default: `<repo>/generated`). The web UI points it
  at `generated/runs/<runId>`.

### Render queue and retention (web UI)
- `RENDER_MAX_CONCURRENCY` - Renders allowed to run in parallel (default: 1)
- `RENDER_MAX_QUEUE` - Pending renders per process before `/api/generate` answers
  `429` with `Retry-After` (default: 4)
- `RENDER_TIMEOUT_MS` - Hard limit for one render; the child process is killed
  when it elapses (default: 120000)
- `REPORT_RUN_TTL_HOURS` - Age at which `generated/runs/<runId>/` is swept
  (default: 24, `0` disables the sweep)

The web UI's `/api/validate` endpoint checks the account of the selected source
before generating a report: `GET /1/user/{user}/listens?count=1` plus
`listen-count` for ListenBrainz, `user.getInfo` for the legacy Last.fm source.
A username is always required and the API has **no fallback to the server
`.env`**, because the endpoint is public and a shared account would leak the
owner's data to every visitor. A Last.fm API key is only requested when the
legacy source is selected.

The account itself is remembered in the visitor's browser by
`web/lib/account.js`: one `localStorage` entry (`sr_account_v1`) holds the
selected source and the last username per source, so `/app`, `/stats` and
`/wrapped` prefill the same account. Every field read back is validated and a
corrupted entry is removed instead of thrown. The Last.fm API key is never
stored; a legacy key written by an older version is deleted on load. Each form
writes the entry after a successful validate, render or fetch, and the shared
**Forget this account** action clears it without touching the `sr_run` cookie or
any rendered report.

`/api/generate` spawns `index.js` with `REPORT_SOURCE`, `REPORT_USERNAME` (and
`REPORT_API_KEY` for Last.fm) plus `REPORT_OUTPUT_DIR` set to a per-browser
run directory, `generated/runs/<runId>/`. The run id is an opaque 128-bit value
stored in an `httpOnly` cookie (`sr_run`), so `/api/report-image`,
`/api/report-images` and `/api/report-assets` can only ever return the caller's
own render — without the cookie they answer 404. The UI ignores responses from
superseded requests. Copy and Share fetch the PNG with `cache: no-store` so the
file always matches the preview; Download is a direct link to the same URL with
`?download=1`, which makes the route answer `Content-Disposition: attachment`,
so the browser saves the file natively instead of the page navigating to a
`blob:` URL (iOS WebKit turned that into "This page couldn't load").

A cached `report.json` is only reused for the period the child process resolved:
`lib/report-cache.js` compares its `monthRange` with the range
`index.js` is about to fetch, so a run directory that outlives a calendar
rollover refetches the new default month instead of re-rendering the old one.
The default period is an empty `from`/`to`, so the request alone cannot tell.

### Render pipeline

A render is three steps, all inside the web process:

1. `/api/generate` validates the body, resolves the run id from the `sr_run`
   cookie (or mints a new one), creates `generated/runs/<runId>/` and builds the
   environment overrides for `index.js`.
2. `web/lib/render-queue.js` runs `node index.js` through a FIFO queue with a
   concurrency limit. The queue resolves `{ status, body, headers }`, which lets
   the route keep answering `429` with `Retry-After` when it is full.
3. `/api/report-image` streams `report.png` from the caller's run directory.

Because every run writes into its own directory, renders of different visitors
cannot overwrite each other; the queue only bounds CPU usage. A request for a
run that already has a *pending* job replaces that job (the same browser changed
a setting and only the newest render matters) and answers
`{ ok: true, superseded: true }`. A queued job of another run is never dropped
and never reported as done. A render that exceeds `RENDER_TIMEOUT_MS` has its
child process killed and the job fails with `Render timed out after Ns`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `RENDER_MAX_CONCURRENCY` | `1` | Renders that may run at the same time |
| `RENDER_MAX_QUEUE` | `4` | Pending jobs before requests are rejected with `429` |
| `RENDER_TIMEOUT_MS` | `120000` | Hard limit per render; the child is killed |

`web/lib/render-queue.js` exports `RenderQueue` (its `run` function is
injectable, so the unit tests drive the queue without spawning `index.js`), the
module-level `enqueueRender()` used by the route and `queueStats()` for
`/api/health`.

### Run retention

`web/lib/retention.js` deletes `generated/runs/<runId>/` directories whose mtime
is older than `REPORT_RUN_TTL_HOURS` (default `24`; `0` disables the sweep).
`/api/generate` and `/api/report-image` call the sweep through
`maybeSweepRuns()`, which runs at most once every 10 minutes and always keeps the
caller's current run. `sweepRuns(baseDir, { now, ttlMs, keep })` is the pure,
unit-tested core.

### Storage

Every artefact path is resolved by `web/lib/storage.js` from a run id alone:
`report.png`, `report.json`, `run.json`, `assets/` and the top-artist/album/track
images. Today there is a single `local` driver that keeps everything under
`generated/runs/<runId>/`; an object store can be added behind the same
interface without touching the route handlers. `/api/health` reports the active
driver (`storage: { driver: 'local' }`) next to the queue snapshot
(`queue: { running, pending, maxConcurrency }`). The `runs`/`bytes` measurement
is cached for 15 s (`web/lib/usage-cache.js`), so the container healthcheck and
any uptime monitor cannot turn the endpoint into a full walk of
`generated/runs/` on every request; `freeBytes` stays live.

### Share actions

The preview panel offers three share actions: native sharing
(`navigator.share({ files })`, only shown where `navigator.canShare` accepts a
PNG), an Instagram Story action that sends the PNG through the same system share
sheet (Instagram exposes no story-posting API a web page may call), and an X
intent link whose `url` is the app itself. `web/lib/share.js` builds the share
text and the intent URL and is covered by `npm --prefix web test`. Below the
share row, once a report exists, a **Statistics** link opens `/stats` in the same
tab.

Interactive hints (source, advanced range, reset, share actions, retry) use the
shared `web/components/Tooltip.jsx` layer, not the browser's `title` tooltip:
the component clones its trigger, adds `aria-describedby`/`role="tooltip"`, and
positions a portal with `@floating-ui/dom` (`offset`, `flip`, `shift`, `size`).
It opens on hover, keyboard focus and touch long-press, closes on Escape or a
pointer down outside, and only fades under `prefers-reduced-motion`. Static
counts that are already visible in text (the `/stats` heatmap day list and tag
counts) keep no tooltip at all.

The rendered PNG is fetched into a ref right after a successful render so both
file-sharing actions (**Share** and **Instagram Story**) can call
`navigator.share()` synchronously inside the click gesture — iOS Safari rejects
it once an `await` has consumed the gesture. `buildNativeSharePayload()` in
`web/lib/share.js` assembles `{ files, text }` from the cached `File`, and the
**Share** button falls back to fetching the PNG only when the prefetch has not
finished (or failed). Where file sharing is unavailable (desktop, older
browsers) the PNG is downloaded and the status line asks the visitor to pick
*Add to story* → choose the image; the app never opens an `instagram-stories://`
URL, because that scheme only accepts a payload from a native app.

The rendered PNG is not hosted, so there is no "copy link" action: a link that
actually shows the report needs per-report hosting. Expiring public report links
(`/r/<id>.png`, 7-day TTL, per-report Open Graph image) need a hosted object
storage driver on top of `web/lib/storage.js`, which is a follow-up of issue #23.

### Fonts
Typst renders the report server-side, so it can only use fonts present on the
machine. `scripts/fetch-fonts.js` downloads a curated set of OFL Google Fonts
plus the Font Awesome Free desktop fonts (needed by the Typst `fontawesome`
package for the report icons) into `fonts/` (git-ignored). `index.js` passes that directory to
`typst compile --font-path`, and `web/app/api/fonts/route.js` passes it to
`typst fonts` so the UI only offers renderable families. The listing is cached
in `web/lib/fonts-cache.js` for ten minutes; a successful `/api/fetch-fonts`
clears it, and the response carries `canDownload`/`canRefresh` so the UI only
shows the **Download Google Fonts** button where the operator allowed it (or
`npm run fonts` on a server without it). The Docker build bakes the fonts into
the runtime image.

## Contributing

When modifying the application:
1. Keep functions small and focused
2. Add error handling for new features
3. Update documentation
4. Test with sample data first (`npm run example`)
5. Verify with real data before committing

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full workflow.
