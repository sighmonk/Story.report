# FAQ

Answers to the most common questions about reports, images, the web UI and
running Story.report. See the [documentation index](./README.md) for the rest.

## Data sources

### Which data source does the report use?
**ListenBrainz** by default. It is free, needs only your username and requires no
API key. Last.fm is still available as a legacy source
(`REPORT_SOURCE=lastfm` or the source selector in the web UI), but since
**1 December 2026** a Last.fm API key only works while its owner holds a Last.fm
Pro subscription. Without Pro every read returns HTTP 403 with error code 33.

Two more options need nothing but a name or a file:

- **Libre.fm** (`REPORT_SOURCE=librefm`, `LIBREFM_USERNAME`) — the free,
  federated scrobbler speaks the same API as Last.fm and needs no key. Its user
  base is small, so it only helps if you already scrobble there.
- **Spotify export** — pick it in the source selector and upload the *Extended
  streaming history* ZIP. Spotify's API has no endpoint for full history and a
  public app can only authorize five users, so the export is the free route: the
  browser unpacks it and only the compact history is uploaded.

### Can I use Spotify, YouTube Music or Tidal directly?
Not through their APIs. Spotify's *recently played* endpoint returns 50 tracks
and its 2026 development mode allows one client ID with five authorized users,
so a public site cannot read a stranger's month. Tidal's API exposes the
catalogue and a user's collection but no listening history, and YouTube Music has
no public API at all. The Spotify export above is the only free, complete route.

### I only scrobble to Last.fm. Can I still use Story.report?
Yes. Import your history into ListenBrainz once at
<https://listenbrainz.org/settings/import/> and keep scrobbling there (or to
both). The report is built from ListenBrainz listens, so nothing is read from
Last.fm.

### How do I import my listening history?
The monthly report and the yearly wrapped deck both read ListenBrainz listens,
so import once and keep scrobbling there.

**From Last.fm**

1. Create or sign in to a ListenBrainz account at
   <https://listenbrainz.org>. (A Last.fm account with a Pro API key also still
   works as a legacy source, without an import.)
2. Open <https://listenbrainz.org/settings/import/>, choose **Last.fm**, enter
   your Last.fm username and start the import.
3. Wait for it to finish — a year of scrobbles can take a while — then render
   the report or the deck. A full year is required for a useful `/wrapped`
   deck.

**From Spotify**

Spotify's API does not expose a listener's full history, so there are two
supported routes plus a third if you already scrobble:

- **Connect Spotify in ListenBrainz** — open the ListenBrainz import page and
  follow the Spotify authorization flow. A verified MetaBrainz email is
  required.
- **Extended Streaming History** — in Spotify open *Account → Privacy settings →
  Download your data → Extended streaming history*, then upload the JSON files
  on the ListenBrainz import page.
- **Via Last.fm** — if Spotify already scrobbles to your Last.fm account, use
  the Last.fm route above.
- **Spotify export source** — choose **Spotify export** instead of an account in
  the generator, statistics or wrapped page and upload the ZIP Spotify emails
  you. Nothing is imported into ListenBrainz; the page reads the file in your
  browser and the server keeps only the compact history for your run.

Pick one source: importing the same history from both Last.fm and Spotify
creates duplicate listens.

### Where does each part of the report come from?
- listens, top artists/albums/tracks: ListenBrainz `/1/user/{user}/listens`
- lifetime listen count: `/1/user/{user}/listen-count`
- album artwork: Cover Art Archive (via the release MBID), then Deezer album search
- artist pictures for the mosaic: Deezer artist search
- tags for the word cloud: MusicBrainz genres and tags

### Is anything stored on the server?
No. The ListenBrainz path passes only your username to a render. A Last.fm API
key stays in your browser, is sent to the server only for that render and is
never logged or stored.

## Report data and time range

### How is the period calculated?
By default, the report covers the previous full calendar month:
- from day 01 of the previous month,
- through the last day of that month (23:59:59).

### Can I change the date range?
Yes. Click a **month tile** to report on that whole month, turn on **Select multiple** to add more months with plain taps (handy on a phone, where there is no Shift key), or Shift-click a second tile on a keyboard to cover a contiguous multi-month range. For an arbitrary range, open **Advanced** and use the "Date From" and "Date To" fields (ISO format: YYYY-MM-DD).

### Is the data all-time?
No. All core metrics are calculated from a single time range (the previous month by default, or your custom range) based on listens inside that window.

### What is on each yearly wrapped slide?
`/wrapped` renders twelve 1080×1920 slides from one calendar year: a cover
collage of the top four artist portraits; a **year in numbers** summary (plays,
listening time, unique artists/albums/tracks, an eight-artist mosaic, the top
artist, album and track, and a heatmap of every day of the year) that can be
posted alone; the **default monthly report** drawn for the whole year; top
artists with a share map where one square is 1% of your plays; top albums; top
tracks; a **discovery** slide with suggestions; genres with a full-slide tag
cloud; a month slide with plays, different albums and different artists; the
listening clock with peak bars in the accent and the weekday×hour matrix;
records (busiest day and week, longest streak, active days, top-5 share, plays
per active day, listening time) and the most played artist; and a closing card. Every slide ends with
"Generated by Story.report", any slide can be opened full size on `/wrapped`,
and **Download all** saves the PDF and every slide as a single ZIP.
The template lives in `lib/wrapped-template.js` (with the monthly body shared
from `lib/monthly-template.js`), so `npm run wrapped:fixture` can render the
whole deck from synthetic data without an account.

### Can I change the wrapped deck's colours?
Yes. The deck renders in a vivid gold accent by default; the **Accent Color** field in the form changes it, keeps the choice in this browser and sends it with the next render. **Top artist**, **Top album** and **Top track** preset the accent from that year's own artwork, using the same palette extraction as the generator's colour presets. Re-rendering for a colour does not fetch the year again.

### Where do the suggestions come from?
The **Beyond your rotation** card on `/stats` and the matching wrapped slide
come from public ListenBrainz data — similar artists and collaborative-filtering
recommendations — plus Deezer for the album slot. They are suggestions, not
plays: an artist outside the range's top 20 that you barely played, an album or
track you did not play at all. No ListenBrainz token is requested or stored, and
a lookup that fails only drops its own slot. The Last.fm source has no
discovery data, so the block is hidden there.

### Where do top tags come from?
Top tags are assembled from the top artists in the selected month: MusicBrainz
genres, Apple's `primaryGenreName` for every artist MusicBrainz has no genre for,
and — when neither answers — Deezer genres. The legacy Last.fm source uses
`artist.getTopTags` instead. Names are merged, so `Hip-Hop/Rap` and `hip hop`
become one word, and non-genre tags (nationalities, "seen live", "favorites",
decades) are dropped.

Each word is weighted by the artist's playcount **and** by how strongly the
provider tags that artist: MusicBrainz gives every tag a vote count (Jamiroquai
is `acid jazz 11`, `funk 6`, `disco 1`), Last.fm a 0–100 count, and Apple/Deezer
a single vote. An artist's plays are split across its tags by vote share, so the
tags of one artist add up to its playcount and a one-vote tag never ties with the
artist's dominant genre — in the story cloud, on `/stats` and in the yearly
wrapped deck. For a release whose genres all carry one vote, each genre gets an
equal share of that release's plays, which is why the **Album genres** rows can
still look similar when every genre comes from the same release.

### Why are there only a few words?
The cloud shows one word per genre, not per artist, and draws from the month's
top 40 artists. By default 30 words are drawn; the sidebar slider (or
`REPORT_WORDCLOUD_TAG_COUNT`) sets any count from 1 to 30. The cloud flows
across the full width of the page and its type range narrows as the count grows,
so the cloud keeps its shape whatever the count. The number of distinct
genres those artists cover is what limits it: a listener who plays mostly one
style gets a cloud dominated by that genre plus a handful of neighbours, while a
mixed month fills the area with the requested words. Only tags that name a real
MusicBrainz genre are used, so invented tags never appear.

### Why is the word cloud missing from my report?
Only when no tag data could be found for any of the month's top artists — for
example when MusicBrainz is down *and* Deezer has no genres for those artists.
The section is hidden instead of printing "No tags found"; retrying later usually
fills it in, and the resolved data is cached for 30 days.

## Images

### Why are some images missing?
Not every provider returns artwork for every entity, and a listen without a
release MBID has no Cover Art Archive entry. The project has fallbacks, but some
entities still end up with the placeholder.

### How does the fallback work?
The artwork carried by the listens themselves is tried first, then the provider
metadata:
- artist: listen artwork -> artist image -> album image -> track image
- album: listen artwork -> album image -> artist image -> track image
- track: listen artwork -> track image -> track album -> track artist -> artist image

## Output files

### Where is the report?
In generated/report.png.

### Where is the API JSON snapshot?
In generated/report.json.

### Where is the Typst source?
In generated/report.typ.

### Where are the downloaded images?
In generated/assets.

## Web UI

### How do I open the web interface?
Run:

```bash
npm run web
```

Then open the local Next.js app in the browser.

### Where does the preview image come from?
The preview is the PNG of the caller's own run, `generated/runs/<runId>/report.png`,
streamed by `/api/report-image` (no-store). The run id lives in an `httpOnly`
cookie (`sr_run`), so another visitor's report is never served: a request without
the cookie gets `404`. A report that needed more than one page is served page by
page with `?page=N` from `report-<n>.png`; the response carries `X-Report-Pages`
so the preview can show `1 / N`, and `?page=` outside the range is a `404`.

### Where are my Last.fm username and API key stored?
They are kept in this browser only. The source and the usernames for ListenBrainz and Last.fm
are remembered in `localStorage` under `sr_account_v1`, so the generator, statistics and yearly
wrapped prefill the same account. The Last.fm API key is never written to storage — it is retyped
for each render (or kept in memory while you stay on the page) and passed to one render only.
Use **Forget this account** on any of the three pages to erase the remembered entry. Older keys
(`storyreport.source`, `storyreport.listenbrainz-username`, `storyreport.lastfm-creds.v2` and the
original `storyreport.lastfm-creds`, which also held an API key) are migrated and deleted on load.
Both fields are required — the public API does not fall back to the instance's `.env`.

### How do I copy or download the finished image?
In the **Preview** panel use **Copy** to copy the PNG to the clipboard or **Download** to download it. Both buttons become active as soon as a report has been generated. Copying an image requires a secure context (HTTPS or `localhost`) — on plain HTTP over a LAN IP use **Download** instead.

### How do I export a custom date range?
The report covers the previous full calendar month by default. Click a month tile to pick one month, turn on **Select multiple** to add or remove months with plain taps, Shift-click another tile to extend the range, or open **Advanced** for the `Date From` / `Date To` inputs. The tiles show which months already have a cached report for this browser.

### Does the default report update when the month changes?
Yes. A report cached for this browser is only reused for the period it was built from, so opening `/app` in a new month with the default period fetches the new month instead of re-rendering the old one. Use **Fetch new data** when you want a fresh fetch inside the same period, for example after scrobbling more of that month.

### How do I choose the period on the statistics page?
`/stats` has the same month tiles plus a **Whole year** select with the last five complete years and the current year so far (`2026 (so far)`, plain `2026` once December 31 makes it complete). An incomplete year shows only the months that have happened, never future zeros. The date fields accept any other range.

### Can I zoom the artist and album treemaps?
Yes. Scroll over a treemap to zoom in and out around the pointer, drag to pan while zoomed, and use the `+`, `−` and **Reset** buttons (or the `+`, `−`, `0` keys and the arrow keys) without a mouse wheel. The map keeps its layout and artwork; only the view is scaled. The page does not scroll while you zoom over the map.

### What is the artist map on the statistics page?
`/stats` groups the top artists that have genre tags by how similar their genres are: two artists with nearly the same tags end up close together, a shared tag family forms a coloured cluster, and the legend names each cluster after its two strongest genres. An artist whose tags differ a lot from everyone else still joins the scene it shares at least one genre with; an artist whose genres nobody else shares is shown as its own island, labelled "no shared genre". The map is computed from your own range's listens and the public genre data of the providers, so the same range always draws the same picture. It needs at least five artists with genre data, so a very short range, or a period whose artists carry no tags, shows a note instead. Hovering a node (or reading the legend) gives the exact plays and genres.

### What do the "How connected" numbers mean?
They describe how the range flows from one artist to the next, using only neighbouring plays by different artists inside the range. **Transition similarity** is how alike consecutive artists are on average, **stays in a cluster** is the share of those jumps that stay inside one cluster of the artist map, **dominant genre** is the biggest share of your play-weighted tags, and **genre spread** is their Shannon entropy in bits. They describe the listening you actually did — not a recommendation or a score.

### What are album genres and track tags?
Next to **Artist genres**, `/stats` ranks the genres of the albums and the tags of the tracks you played most in the range. They come from MusicBrainz's own tags for those specific releases and recordings, weighted by how often you played each one, so they describe the records rather than the artists. Each release's plays are split across its genres by vote share, so the values are weighted plays rather than a raw playcount. They appear only when that data exists: the Last.fm source does not provide it, and a release or recording without a MusicBrainz id is skipped instead of guessed.

### How do I report a bug or suggest a feature?
Use **Report a bug** in the footer — the landing page, the generator, the statistics page, the yearly wrapped deck and the legal pages all carry it. It opens the GitHub issue chooser, so a bug report starts from the bug template and a feature request from the feature one. Security problems belong in the private advisory link the chooser shows, not in a public issue.

## Customization

### Which modules can I disable?
All main modules can be toggled on/off in the web UI:
- **Statistics** - Artists, albums, tracks count
- **Top Artists Mosaic** - Grid of top artist images
- **Top Items** - Top artist, album, and track sections
- **Word Cloud** - Tag cloud from top artists

### How do I disable a module?
In the web UI, uncheck the corresponding checkbox in the "Modules" section.

### Why does my report have two pages?
Each page is one Instagram Story, and the report no longer shrinks itself to fit a
single one: with several "More insights" modules on, whatever does not fit flows
to a second page instead of losing content. The preview shows `1 / N` next to the
arrows, and Copy, Download and Share act on the page in view. Uncheck a module to
get back to one page; the report tells you when it needs two.

### What is the default look?
A near-black background (`#0f0f0f`) with a cyan accent (`#00d9ff`), the same pair `config.js` uses for the CLI. The default font is the first family the server can render out of Segoe UI, Roboto, Open Sans, Lato and Inter: a machine with system fonts usually gets Segoe UI, while the deployed instance bundles the Google Fonts catalogue and therefore uses Inter. Every choice can be changed in the sidebar and **Reset look** restores these defaults.

### What is the mosaic?
The top artists mosaic shows album artwork for your top artists in a dynamic grid. The picker offers 4 artists (one row), 5 artists (one large picture plus four small ones) or 8 artists (two rows); `REPORT_MOSAIC_ARTIST_COUNT` accepts 2-10 for the CLI and the API.

### What about text color?
The report has three text color modes:
- **Auto** (default) - Automatically chooses white or black based on the background luminance
- **Light** - Always uses white text
- **Dark** - Always uses black text

Use "Auto" mode for best contrast on custom backgrounds.

### How do I change the font?
Use the web UI **Font** dropdown - it groups **40+ fonts** (Sans-serif, Serif, Monospace, Display/Decorative) plus the `Mono preset` and `Serif preset`. Only fonts Typst can actually render on your machine are shown (auto-detected via `typst fonts`). You can also edit `config.js` and set `typography.font` to any renderable font name; if a font is missing, the report falls back to `Segoe UI`.

### Can I use two different fonts?
Yes. The **Primary Font** is used for the base text (big numbers, top item names, word cloud). Tick **different from primary** next to **Secondary Font** to pick a different family for labels and captions (header, `scrobbles`, `N artists/albums/tracks`, `Top artist/album/track`, playcount sublines, `Top tags`, footer). By default the secondary font is the same as the primary, i.e. the classic single-font report. On the CLI it maps to `REPORT_FONT` and `REPORT_FONT_SECONDARY` (or `config.typography.fontSecondary`).

### Only a few fonts show up on my server. How do I get more?
Typst can only use fonts installed on the machine. To make Story.report work everywhere, it can bundle a curated set of Google Fonts into a local `fonts/` directory and pass it to Typst with `--font-path`. Download them with either:
- the **Download Google Fonts** button in the web UI (next to the font dropdown), when the instance allows it, or
- `npm run fonts` on the command line (`npm run fonts -- --force` to re-download).

The button is optional and only appears when the operator set `ALLOW_FONT_DOWNLOAD=true`: it writes into `fonts/` on the server. Where downloads are disabled, the button is simply not shown, because the deployment is expected to bundle the families with `npm run fonts` (the Docker image does this during the build). A successful download refreshes the dropdown automatically.

The catalog includes Roboto, Open Sans, Montserrat, Poppins, Inter, Playfair Display, Lora, JetBrains Mono, Bebas Neue, Lobster and more (all OFL-licensed). In Docker the fonts are baked in during the image build, so no action is needed after deploy. Use `REPORT_FONTS_DIR` to point at a different directory.

### How do the image color presets work?
In the web UI, open **Color Presets from Image** and click `Top Artist`, `Top Album`, or `Top Track`. The report downsamples the artwork, runs median-cut quantization to build a palette, then proposes two colors: a **background** (dominant color, darkened when dark) and an **accent** (most vibrant color distinct from the background). The accent is then adjusted (lightened on dark backgrounds, darkened on light ones) until it reaches a **WCAG AA contrast ratio of at least 4.5:1** against the background, so accent-colored text stays clearly readable. Both colors are applied to the form and the report regenerates automatically.

### What are the tag cloud sizes?
Tags are displayed with primaviz' `word-cloud`: a spiral cloud that fills the
row under the **Top tags** label, with the same margin on the left and on the
right. The most played word is drawn at up to **92pt**, the least played at
**28pt** (both shrink further as you ask for more words so every tag still
fits), in shades of your accent colour: the full accent for the bigger genres, a
darker (or, on light backgrounds, lighter) shade of the same hue for the smaller
ones. Every shade stays at 3:1 contrast against the page, so the small words
never jump to white or grey.

ListenBrainz includes the artist's non-genre MusicBrainz tags by default. Untick
**Also include tags** in the sidebar to keep the cloud to genres only. Last.fm
has no separate genre vocabulary, so its artist tags are used as the pool.

### Why does the report not say the listening time is estimated?
Some providers (and some imported histories) carry no track duration, so the
listening time adds 3.5 minutes per undated listen. The image shows only the
total (`3 days, 20 hours`); the `/stats` page still tells you how much of that
number was estimated.

## Running the app

### Minimum requirements
- Node.js 20+
- Typst CLI
- LASTFM_API_KEY and LASTFM_USERNAME in .env

### Start command

```bash
npm start
```

## Debugging

### Typst does not work
Check:

```bash
typst --version
```

### The report has no data
Make sure the account has scrobbles in the previous month and that the API key is valid.
