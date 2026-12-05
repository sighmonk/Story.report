# Getting Started

Setup instructions for running Story.report locally, either as a CLI report
generator or with the web UI.

## 1. Install Typst

Windows:

```powershell
choco install typst
```

macOS:

```bash
brew install typst
```

Linux (Debian/Ubuntu):

```bash
sudo apt-get install typst
```

Verify:

```bash
typst --version
```

## 2. Install dependencies

Node.js 20 or newer is required.

```bash
npm install
```

For the web UI:

```bash
cd web
npm install
```

## 3. Configure .env

ListenBrainz is the default source and needs no API key:

```env
LISTENBRAINZ_USERNAME=your_username
```

Create a ListenBrainz account at <https://listenbrainz.org>. If your history is
only on Last.fm — or on Spotify, which does not expose its full history through
an API — import it once from <https://listenbrainz.org/settings/import/>: the
report is built from ListenBrainz listens. See
[How do I import my listening history?](faq.md#how-do-i-import-my-listening-history)
for the Last.fm and Spotify routes.

Two shortcuts skip that import:

- **Libre.fm** — the free, federated scrobbler speaks the same API as Last.fm and
  needs no key: set `REPORT_SOURCE=librefm` and `LIBREFM_USERNAME`. Pick it from
  the source selector in the web UI as well.
- **Spotify export** — request *Extended streaming history* at
  <https://www.spotify.com/account/privacy/>, then choose **Spotify export** in
  the web UI and pick the ZIP. It is unpacked and compacted in your browser; only
  the compact history is uploaded, once per browser run.

### Legacy: Last.fm

Since **1 December 2026** a Last.fm API key only works while its owner has a
Last.fm Pro subscription, so the Last.fm source is kept for existing setups:

```env
REPORT_SOURCE=lastfm
LASTFM_API_KEY=your_api_key
LASTFM_USERNAME=your_username
```

Without Pro, every Last.fm read returns HTTP 403 with error code 33 and the
generator tells you to switch to ListenBrainz.

## 4. (Optional) Bundle extra fonts

Typst can only render fonts installed on the machine. On a minimal server only a
few may be present, so Story.report can download a curated set of Google Fonts
into a local `fonts/` directory:

```bash
npm run fonts
```

You can also click **Download Google Fonts** in the web UI. In Docker the
fonts are downloaded automatically during the image build.

## 5. Generate the report

```bash
npm start
```

Or run the web UI:

```bash
npm run web
```

The landing page lives at `/` and the generator at `/app`
(http://localhost:3000/app).

## 6. Find the output

- image: generated/report.png
- Typst source: generated/report.typ
- helper images: generated/assets

The report covers the previous full calendar month, from day 01 to the last day of that month.

## Next steps

- [Architecture](./architecture.md) — how the generator and web UI fit together.
- [Development](./development.md) — repository layout, commands and conventions.
- [Deployment](./deployment.md) — Docker, CI/CD and server deployment.
- [Publishing on a custom domain](./cloudflare-tunnel.md) — Cloudflare Tunnel setup.
- [FAQ](./faq.md) — common questions and troubleshooting.
