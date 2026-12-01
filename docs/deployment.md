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

## Health endpoint

`GET /api/health` returns `{ "ok": true, "version": "<package version>" }` with
`Cache-Control: no-store`. Use it for container health checks, uptime monitoring
and the post-deploy verification step.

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
