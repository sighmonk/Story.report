# Story.report

<img src="web/public/brand/mark.svg" alt="Story.report logo" width="64" height="64" />

<img height="520" alt="Example Story.report output" src="https://github.com/user-attachments/assets/2b8c4a02-f685-4cb4-a1b1-f221875311c0" />

[![CI](https://github.com/sighmonk/Story.report/actions/workflows/ci.yml/badge.svg)](https://github.com/sighmonk/Story.report/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](.nvmrc)

Generate an Instagram Story (1080×1920) report from your monthly
listening data, with a web UI for configuring, previewing and exporting the
result. ListenBrainz is the default source; Libre.fm and Last.fm are
alternatives, and a Spotify export can be imported directly.

## Features

- **Monthly report** — a ready-to-post 1080×1920 image with listen counts, top artists, albums and tracks.
- **Free data source** — ListenBrainz needs only a username: no API key, no paid tier. Libre.fm works the same way, and Spotify's own data export can be imported in the browser. Last.fm remains selectable as a legacy source.
- **Live web UI** — configure everything on the left, preview the rendered story on the right.
- **Composable modules** — toggle statistics, the top-artists mosaic, top items and the tag word cloud.
- **Two fonts** — separate primary and secondary families with a bundled OFL catalogue.
- **Color presets from artwork** — median-cut palette extraction with WCAG contrast enforcement.
- **Smart image fallbacks** — artwork is resolved through a chain of listen, album and artist sources.
- **Export actions** — copy the PNG to the clipboard, download it, or share it: native share sheet, Instagram Story and X intent.
- **Your own label** — replace the username in the header with a display name.
- **Self-hostable** — one container with Node.js, Typst and the fonts baked in.

## Quick start

```bash
npm install
npm --prefix web install
cp .env.example .env      # add LISTENBRAINZ_USERNAME
npm start                 # -> generated/report.png
npm run web               # landing at http://localhost:3000, generator at /app
```

Listening history lives on Last.fm? Import it into ListenBrainz once
(<https://listenbrainz.org/settings/import/>), or run with
`REPORT_SOURCE=lastfm` and a Last.fm Pro API key. Scrobbling to Libre.fm works
with `REPORT_SOURCE=librefm` and `LIBREFM_USERNAME`, and Spotify users can pick
the **Spotify export** source in the web UI and upload their *Extended streaming
history* ZIP, which is parsed in the browser.

[Typst](https://typst.app/) must be available on `PATH`. Full instructions are in
[docs/getting-started.md](docs/getting-started.md).

## Documentation

| Document | Description |
| --- | --- |
| [docs/README.md](docs/README.md) | Documentation index |
| [Getting started](docs/getting-started.md) | Install, configure and run |
| [Development](docs/development.md) | Repository layout, commands, environment variables |
| [Architecture](docs/architecture.md) | Generator, Typst template and web UI |
| [Deployment](docs/deployment.md) | Docker, CI/CD, server deployment |
| [Custom domain](docs/cloudflare-tunnel.md) | Publish on your own domain with Cloudflare Tunnel |
| [FAQ](docs/faq.md) | Common questions and troubleshooting |
| [Roadmap](docs/roadmap.md) | Planned features and stack decisions |

## Project structure

```text
.
├── index.js          # generator: Last.fm -> Typst -> PNG
├── config.js         # layout, colors and typography defaults
├── web/              # Next.js app: landing (App Router), generator UI, API routes
├── scripts/          # font downloader
├── docs/             # documentation
├── deploy/           # docker-compose example
└── generated/        # runtime output (git-ignored)
```

## Contributing

Every change goes through an issue, a branch, a pull request and a review-free
squash merge — see [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, commit
conventions and the checks that must pass.

## Security

Report vulnerabilities privately via GitHub Security Advisories, as described in
[SECURITY.md](SECURITY.md). Never commit credentials: `.env` is git-ignored and
CI runs a secret scan.

## License

[MIT](LICENSE)
