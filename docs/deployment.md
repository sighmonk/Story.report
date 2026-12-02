# Deployment

Story.report ships as a single container that contains Node.js, the Next.js web
UI and the Typst binary, with the font catalogue baked in at build time.

## Container image

```bash
docker build -t story-report .
docker run --rm -p 3000:3000 \
  --env-file .env \
  -v "$PWD/generated:/app/generated" \
  story-report
```

`generated/` holds the rendered report; mount it if you want the PNG on the
host. Web renders land in `generated/runs/<runId>/` (one directory per browser,
kept private by an `httpOnly` cookie), CLI runs in `generated/`. Everything else
(fonts, node_modules, `.next`) is inside the image.

Build arguments allow pinning versions:

```bash
docker build --build-arg TYPST_VERSION=0.15.1 --build-arg NODE_VERSION=20 -t story-report .
```

Images built from `main` are published to the GitHub Container Registry:

```bash
docker pull ghcr.io/sighmonk/story.report:latest
docker pull ghcr.io/sighmonk/story.report:sha-<commit>
```

## Render queue and retention

Each browser render is queued in-process and writes to its own
`generated/runs/<runId>/` directory. Three variables tune the queue and one the
cleanup — set them in `.env` or as container environment variables:

| Variable | Default | Effect |
| --- | --- | --- |
| `RENDER_MAX_CONCURRENCY` | `1` | Renders that run at the same time. Raise it only if the host has spare CPU: Typst saturates a core per render. |
| `RENDER_MAX_QUEUE` | `4` | Pending renders before `/api/generate` answers `429` with a `Retry-After` header. |
| `RENDER_TIMEOUT_MS` | `120000` | Hard limit per render; the `index.js` child process is killed when it elapses. |
| `REPORT_RUN_TTL_HOURS` | `24` | Run directories older than this are deleted by the sweep that `/api/generate` and `/api/report-image` trigger at most every 10 minutes. `0` disables the sweep. |

The sweep never removes the directory of the run that triggered it, so a slow
render or an open preview is safe. Mount `generated/` only if you want the
artefacts on the host; the server does not need them.

## Abuse protection

The app is meant for one small machine, so every expensive action is bounded by
an environment variable. Cloudflare rate-limiting rules remain the first line of
defence; these limits also protect direct access to the container.

| Variable | Default | Effect |
| --- | --- | --- |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Window of the in-memory token bucket shared by the API routes. |
| `RATE_LIMIT_MAX` | unset | Shared burst size; a route-specific value wins. |
| `RATE_LIMIT_GENERATE_MAX` | `30` | Renders allowed per client per window. |
| `RATE_LIMIT_VALIDATE_MAX` | `60` | Account checks allowed per client per window. |
| `RATE_LIMIT_FONTS_MAX` | `10` | Font listings allowed per client per window. |
| `RATE_LIMIT_FONT_REFRESH_MAX` | `3` | `?refresh=1` font listings per client per window. |
| `RATE_LIMIT_FONT_DOWNLOAD_MAX` | `3` | Font downloads per client per window. |
| `MAX_JSON_BYTES` | `8192` | Largest accepted JSON request body; larger bodies answer `400`. |
| `REPORT_MAX_RUNS` | `200` | Run directories kept before the oldest are evicted. `0` disables. |
| `REPORT_MAX_DISK_MB` | `2048` | Storage budget of `generated/runs/`; over budget, new renders answer `503`. `0` disables. |
| `ALLOW_FONT_DOWNLOAD` | unset (`false`) | Enables `POST /api/fetch-fonts`. Keep it off on a public instance. |
| `ALLOW_FONT_DOWNLOAD_FORCE` | unset (`false`) | Allows `{ "force": true }` to re-download the whole catalogue. |
| `ALLOW_FONT_REFRESH` | unset (`false`) | Allows `/api/fonts?refresh=1` to bypass the cache. |
| `FONT_DOWNLOAD_TIMEOUT_MS` | `600000` | Hard limit on a font download; the child process is killed when it elapses. |
| `FONT_LIST_TIMEOUT_MS` | `15000` | Hard limit on `typst fonts`. |

Field validation rejects usernames over 64 characters, display names over 40,
footers over 120, fonts over 80, non-`#rrggbb` colours, invalid or reversed
dates and a mosaic size outside 2–10 with `400` naming the limit.

### Fonts are an operator action

Downloading fonts writes into `fonts/` inside the container. On a public
instance leave `ALLOW_FONT_DOWNLOAD` unset: the endpoint answers `403`, the UI
hides the button and a short note under the font dropdown points at
`npm run fonts` instead. To populate the catalogue, bake the fonts into the
image (the Dockerfile already does) or run
`docker compose exec app npm run fonts` once. A successful download clears the
font cache, so the next `/api/fonts` listing (and the UI count) reflects the new
families without a restart.

## CI/CD

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/ci.yml` | Pull requests, pushes to `main` | Installs dependencies, validates every JS file, builds the web app, runs the web unit tests, exports the static landing bundle, renders a sample report, runs a secret scan |
| `.github/workflows/cd.yml` | Pushes to `main` | Builds and pushes the container image, then deploys over SSH and waits for the health endpoint |
| `.github/workflows/pages.yml` | Pull requests and pushes to `main` that touch the landing page | Builds `web-landing/dist` and deploys it to Cloudflare Pages; skipped with a notice when the Cloudflare secrets are absent |
| `.github/workflows/codeql.yml` | Push to `main`, weekly | CodeQL analysis for JavaScript/TypeScript |

`main` is protected: pull requests are required, and the `Build & test` and
`Secret scan` checks must pass before a merge.

### Required repository secrets

Configured under **Settings → Secrets and variables → Actions**:

| Secret | Purpose |
| --- | --- |
| `DEPLOY_HOST` | Server address reachable from the runner (Tailscale name or IP) |
| `DEPLOY_USER` | SSH user allowed to run the deploy script |
| `DEPLOY_SSH_KEY` | Private SSH key (contents of the `.pub` counterpart is in `authorized_keys`) |
| `TS_OAUTH_CLIENT_ID` / `TS_OAUTH_SECRET` | Tailscale OAuth client tagged `tag:ci` so the runner can join the tailnet |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | Optional; enables the Cloudflare Pages deploy of the static landing page (see [cloudflare-tunnel.md](./cloudflare-tunnel.md)) |

Repository **variables** used by the Pages workflow: `APP_URL` (generator origin),
`SITE_URL` (landing origin) and `PAGES_PROJECT` (Pages project name).

`GITHUB_TOKEN` is used for the registry push — no extra secret is needed for GHCR.

Never commit these values to the repository. The runtime Last.fm credentials live
in `/srv/story-report/.env` on the server (mode `600`), not in Git.

## Server layout

```text
/srv/story-report/
├── .env            # LASTFM_API_KEY, LASTFM_USERNAME (never committed)
├── deploy.sh       # pull latest image, restart, verify health
├── docker-compose.yml
└── generated/      # persistent report output
```

`deploy.sh` is intentionally not part of this repository because it is
host-specific. A minimal version:

```bash
#!/usr/bin/env bash
set -euo pipefail

cd /srv/story-report
docker compose pull
docker compose up -d --remove-orphans
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3000/api/health > /dev/null; then
    echo "healthy"
    exit 0
  fi
  sleep 2
done
echo "health check failed" >&2
exit 1
```

The CI job calls it non-interactively (`sudo -n /srv/story-report/deploy.sh`), so
the deploy user needs a matching `sudoers` entry restricted to that script.

## Go-live checklist

Everything the application can enforce is already in the image; the items marked
*(owner)* need the Cloudflare account, the host or the DNS zone and cannot be
verified from the repository alone.

**Hosting (owner)**

- [ ] Tunnel hostname answers on HTTPS. In Cloudflare → SSL/TLS set **Full
      (strict)** (the container serves HTTPS through the tunnel) and enable
      **Always Use HTTPS** and **HSTS** (start with a short `max-age`).
- [ ] Cache bypass for `/api/*` and `/api/report-image`, cache for
      `/_next/static/*` (see
      [cloudflare-tunnel.md](./cloudflare-tunnel.md#4-tune-caching-and-security)).
- [ ] `docker compose` uses `restart: unless-stopped` and a pinned image tag
      (`sha-<commit>`), so a rollback is a tag change.

**Abuse protection (shipped + owner)**

- [x] Application-side per-IP rate limits on `POST /api/generate` and
      `POST /api/validate` answer 429 with `Retry-After`
      (`web/lib/rate-limit.js`).
- [x] Body caps, read-only disk budget, render timeout and queue cap
      (`web/lib/limits.js`, `web/lib/disk-budget.js`, `web/lib/render-queue.js`).
- [ ] *(owner)* Turnstile widget keys set on the public instance
      (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` at build, `TURNSTILE_SECRET_KEY` at
      runtime) — see **Human verification** below.
- [ ] *(owner)* Cloudflare rate-limiting rules as an edge backstop.

**Observability (shipped + owner)**

- [x] `GET /api/health` returns queue, storage, limits and the last hour of
      render metrics with `Cache-Control: no-store`.
- [x] Structured render logs without credentials or usernames
      (`web/lib/log.js`).
- [ ] *(owner)* Uptime monitor on `/api/health`; alert when `ok` is false for
      5 minutes, when `storage.freeBytes` drops, or when
      `metrics.p95Ms` stays high.

**Legal and privacy (shipped)**

- [x] `/privacy` and `/terms`, linked from every footer including the static
      landing bundle.
- [x] The footer states the data sources and that the site is not affiliated
      with MetaBrainz, Last.fm or Instagram.
- [x] No analytics or third-party scripts.

**Operations (owner)**

- [ ] `.env` and `.cloudflared.env` live only on the server, backed up outside
      the repository.
- [ ] Rotate the Last.fm API key (when the legacy source is used) and the tunnel
      token by replacing the values, restarting the container and the connector,
      then confirming `/api/health` and one render.
- [ ] Rehearse a rollback once: pull the previous `sha-` tag, `docker compose up
      -d`, generate a report.

`GET /api/health` is the fastest post-deploy check:

```bash
curl -fsS https://report.example.com/api/health | jq '{ok, queue, storage, metrics}'
```

## Health endpoint

`GET /api/health` returns the package version together with the live queue and
storage driver with `Cache-Control: no-store`:

```json
{
  "ok": true,
  "version": "1.0.0",
  "queue": { "running": 0, "pending": 0, "maxConcurrency": 1 },
  "storage": { "driver": "local", "runs": 12, "bytes": 48234496, "freeBytes": 21474836480, "maxRuns": 200, "maxBytes": 2147483648 },
  "limits": { "maxJsonBytes": 8192, "rateLimitWindowMs": 60000 },
  "metrics": { "windowMs": 3600000, "total": 4, "lastHour": 2, "failuresLastHour": 0, "failureRateLastHour": 0, "p95Ms": 4200, "lastRenderAt": "2026-12-02T10:00:00.000Z" }
}
```

Use it for container health checks, uptime monitoring and the post-deploy
verification step. Alert on `storage.freeBytes` and on `storage.bytes` nearing
`storage.maxBytes` so the box never fills before the retention sweep runs.

## Rollback

```bash
docker pull ghcr.io/sighmonk/story.report:sha-<previous-commit>
docker tag ghcr.io/sighmonk/story.report:sha-<previous-commit> ghcr.io/sighmonk/story.report:latest
docker compose up -d
```

Alternatively revert the offending commit with a pull request; the CD pipeline
republishes the previous state.

## Public hosting

See [cloudflare-tunnel.md](./cloudflare-tunnel.md) for exposing the container on
a custom domain.

### Human verification (Turnstile)

`/api/generate` accepts an optional Cloudflare Turnstile token. Set
`TURNSTILE_SECRET_KEY` at runtime to require it and
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` at build time so the generator renders the
widget. With no secret the check is skipped, so local development and
single-user deployments are unchanged.

### Legal pages

`/privacy` and `/terms` describe what the instance stores (no accounts, no
analytics, credentials only for the duration of a render, reports deleted by
retention) and the fair-use terms for a small server. Both are linked from every
footer, including the static landing bundle (`scripts/export-landing.js` copies
them next to `index.html`).

### Logs and metrics

Renders log one JSON line when requested and one when finished
(`web/lib/log.js`): timestamp, level, event, source, duration, status and
whether the job was superseded. Credentials and usernames are dropped before
the line is written. `web/lib/metrics.js` keeps an in-memory ring buffer of the
last hour of renders (count, failure rate, p95 duration) and `/api/health`
exposes it under `metrics`.
