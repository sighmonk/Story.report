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

Build arguments allow pinning versions and set the public Turnstile site key
(see [Human verification](#human-verification-turnstile)):

```bash
docker build --build-arg TYPST_VERSION=0.15.1 --build-arg NODE_VERSION=20 \
  --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY=0x4AAA -t story-report .
```

Images built from `main` are published to the GitHub Container Registry:

```bash
docker pull ghcr.io/sighmonk/story.report:latest
docker pull ghcr.io/sighmonk/story.report:sha-<commit>
```

The package is public, so a server can pull it without registry credentials.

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
| `STATS_TIMEOUT_MS` | `60000` | Wall-clock budget for one `/api/stats` fetch; when it expires the listen pagination is aborted and the route answers `504`. `0` disables the budget. |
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
| `.github/workflows/ci.yml` | Pull requests, pushes to `main` | Installs dependencies, audits them for high-severity advisories, validates every JS file, builds the web app, runs the web unit tests, exports the static landing bundle, renders a sample report, runs a secret scan |
| `.github/workflows/cd.yml` | Pushes to `main` | Builds and pushes the container image to GHCR, then runs `deploy.sh` over SSH; the host pins the new `sha-` tag, pulls it and waits for the health endpoint |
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

`TURNSTILE_SITE_KEY` (a repository **variable**, not a secret: the site key is
public) is passed to the image build as `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, so the
generator form renders the widget on the published image.

`GITHUB_TOKEN` is used for the registry push — no extra secret is needed for GHCR.

Never commit these values to the repository. The server keeps only
`IMAGE_TAG` and, when Turnstile is enabled, `TURNSTILE_SECRET_KEY` in
`/srv/story-report/.env` (mode `600`): the web app is credential-free because
every visitor brings their own source account. Source credentials in `.env` are
only needed for the CLI.

## Server layout

```text
/srv/story-report/
├── .env               # IMAGE_TAG (+ TURNSTILE_SECRET_KEY when enabled)
├── .cloudflared.env   # TUNNEL_TOKEN
├── deploy.sh          # pull the pinned image, restart, verify health
├── rollback.sh        # pin a previous sha- tag and restart
├── docker-compose.yml
└── generated/         # persistent report output
```

The compose file pins `image: ghcr.io/sighmonk/story.report:${IMAGE_TAG}`; the
tag lives in `.env` (`IMAGE_TAG=sha-<12 hex chars>`). `deploy.sh` and
`rollback.sh` are intentionally not part of this repository because they are
host-specific. A minimal `deploy.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

cd /srv/story-report
TAG="sha-$(git -C app rev-parse --short=12 HEAD 2>/dev/null || echo unknown)"
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=${TAG}/" .env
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

The CD job sshs into the host and runs this through `sudo -n`; the runner does
not know the tag in advance, so the host derives it from the checked-out commit
that triggered the run. If you prefer the runner to pass the tag, export it as
`IMAGE_TAG` and have the script honour `IMAGE_TAG` when it is already set.

The CI job calls it non-interactively (`sudo -n /srv/story-report/deploy.sh`), so
the deploy user needs a matching `sudoers` entry restricted to that script.

## Uptime monitoring

Point an external (or on-host) probe at `GET /api/health` and alert when it has
failed for 5 minutes. With the Prometheus stack already running on the host, a
blackbox exporter covers both the tunnel and the origin:

```yaml
# /srv/monitoring/docker-compose.yml (excerpt)
  blackbox:
    image: prom/blackbox-exporter:latest
    restart: unless-stopped
    volumes:
      - ./blackbox/blackbox.yml:/config/blackbox.yml:ro

  prometheus:
    # existing service; add the probe target and the rule file below
```

```yaml
# /srv/monitoring/blackbox/blackbox.yml
modules:
  http_2xx:
    prober: http
    timeout: 5s
    http:
      preferred_ip_protocol: ip4
      valid_status_codes: [200]
```

```yaml
# /srv/monitoring/prometheus/prometheus.yml (additions)
rule_files:
  - /etc/prometheus/rules/*.yml

scrape_configs:
  - job_name: story-report
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
          - https://report.example.com/api/health
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: blackbox:9115
```

```yaml
# /srv/monitoring/prometheus/rules/story-report.yml
groups:
  - name: story-report
    rules:
      - alert: StoryReportDown
        expr: probe_success{job="story-report"} == 0
        for: 5m
        labels:
          severity: page
        annotations:
          summary: "Story.report health check failing for 5 minutes"
          description: "{{ $labels.instance }} has answered no 2xx since 5m."
      - alert: StoryReportSlow
        expr: probe_duration_seconds{job="story-report"} > 3
        for: 15m
        labels:
          severity: warn
```

```yaml
# /srv/monitoring/alertmanager/alertmanager.yml
route:
  receiver: ntfy
  group_by: [alertname]
  group_wait: 10s
  group_interval: 2m
  repeat_interval: 4h
receivers:
  - name: ntfy
    webhook_configs:
      - url: http://ntfy/<topic>     # ntfy container on a shared Docker network
        send_resolved: true
```

Attach Alertmanager to the ntfy network (`networks: [default, ntfy]`, with
`ntfy` declared `external: name: ntfy_default`) so `http://ntfy/<topic>` resolves
inside Docker, and subscribe the phone app to that topic. Add
`alerting.alertmanagers` to `prometheus.yml` pointing at `alertmanager:9093`.

Keep an external watchdog as well: a probe that runs on the same machine cannot
report a dead ISP link or a powered-off host. A free UptimeRobot/Better Stack
monitor on the same URL, or a Cloudflare Health Check, closes that gap.

The health payload is the source for the other thresholds: alert when
`storage.freeBytes` drops below a few GB, when `storage.bytes` approaches
`storage.maxBytes`, or when `metrics.p95Ms` stays above a second for a while.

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
      (`sha-<commit>`), so a rollback is a tag change
      ([deploy/docker-compose.yml](../deploy/docker-compose.yml)).

**Abuse protection (shipped + owner)**

- [x] Application-side per-IP rate limits on `POST /api/generate` and
      `POST /api/validate` answer 429 with `Retry-After`
      (`web/lib/rate-limit.js`).
- [x] Body caps, read-only disk budget, render timeout and queue cap
      (`web/lib/limits.js`, `web/lib/disk-budget.js`, `web/lib/render-queue.js`).
- [ ] Turnstile is optional: the instance can launch on the rate limits alone
      (app + edge). To enable it, set the `TURNSTILE_SITE_KEY` repository
      variable and `TURNSTILE_SECRET_KEY` on the host — see **Human
      verification** below.
- [ ] *(owner)* Cloudflare rate-limiting rules as an edge backstop.

**Observability (shipped + owner)**

- [x] `GET /api/health` returns queue, storage, limits and the last hour of
      render metrics with `Cache-Control: no-store`.
- [x] Structured render logs without credentials or usernames
      (`web/lib/log.js`).
- [ ] *(owner)* Uptime monitor on `/api/health`; alert when `ok` is false for
      5 minutes, when `storage.freeBytes` drops, or when
      `metrics.p95Ms` stays high — see **Uptime monitoring** above for the
      blackbox-exporter, rule and ntfy wiring.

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
`storage.maxBytes` so the box never fills before the retention sweep runs. The
walk that produces `storage.runs`/`storage.bytes` is cached for 15 s, so polling
the endpoint often costs one directory walk per window, not one per request;
`freeBytes` is read live on every call.

## Rollback

The image tag lives in `.env`, so a rollback never rebuilds anything:

```bash
cd /srv/story-report
PREVIOUS=sha-<previous-commit>
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=${PREVIOUS}/" .env
docker compose pull app
docker compose up -d --remove-orphans
curl -fsS http://127.0.0.1:3000/api/health | jq '{ok, version}'
```

`rollback.sh` on the host wraps the same three steps. The previous image stays
in the local Docker cache, so the pull is usually a no-op and the switch takes
seconds. Afterwards generate one report to confirm the rolled-back build works,
then record the tag you returned to.

Alternatively revert the offending commit with a pull request; the CD pipeline
publishes and deploys the previous state as a fresh `sha-` tag.

## Public hosting

See [cloudflare-tunnel.md](./cloudflare-tunnel.md) for exposing the container on
a custom domain.

### Human verification (Turnstile)

`/api/generate` accepts an optional Cloudflare Turnstile token. Create a
**Managed** widget for the production hostname in the Cloudflare dashboard, then:

- put the **site key** in the repository variable `TURNSTILE_SITE_KEY` so the CD
  build passes it as `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the key is inlined into
  the client bundle, so it cannot be added to a running container), and
- put the **secret key** in `/srv/story-report/.env` as `TURNSTILE_SECRET_KEY`.

With the secret set, `/api/generate` and `/api/wrapped` reject requests without a
valid token; with the site key set, the generator renders the widget. With
neither set the check is skipped, so local development and single-user
deployments are unchanged. Setting only the secret makes the API refuse every
request, because the form cannot produce a token — set both or neither, and
rebuild the image (`deploy.sh`) after changing the site key.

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
