# Publishing on a custom domain with Cloudflare Tunnel

The app is a Node.js server that renders images with the Typst binary and writes
files to disk, so it cannot be hosted on a static platform such as Cloudflare
Pages. Cloudflare Tunnel is the shortest path: it gives the container a public
HTTPS hostname on a domain you already control, without opening ports or buying
a VPS.

```text
user ──HTTPS──▶ Cloudflare edge ──tunnel──▶ cloudflared ──▶ app:3000
```

No inbound firewall rules, no port forwarding, and the origin IP stays hidden.

## Prerequisites

- Domain added to a Cloudflare account (nameservers pointed at Cloudflare).
- The container running on the server behind `localhost:3000`
  (see [deployment.md](./deployment.md)).
- Docker Compose on the server, or the `cloudflared` binary as a systemd service.

## 1. Create the tunnel

1. Open **Cloudflare dashboard → Zero Trust → Networks → Tunnels**.
2. **Create a tunnel** → connector **Cloudflared** → name it e.g. `story-report`.
3. Copy the tunnel token from the install screen.

## 2. Run the connector

The repository ships an example compose file at
[`deploy/docker-compose.yml`](../deploy/docker-compose.yml). Copy it to the
server and provide the token through an environment file:

```bash
# /srv/story-report/.cloudflared.env
TUNNEL_TOKEN=<token from the dashboard>
```

```bash
docker compose up -d
```

The `cloudflared` service joins the tunnel; the `app` service is only reachable
inside the compose network (`http://app:3000`).

## 3. Add a public hostname

In the tunnel configuration add a **Public hostname**:

| Field | Value |
| --- | --- |
| Subdomain | `report` |
| Domain | `example.com` |
| Path | *(empty)* |
| Service type | `HTTP` |
| URL | `app:3000` |

Cloudflare creates the proxied `CNAME` record automatically. Set
**SSL/TLS → Overview → Full (strict)** so traffic between the edge and the tunnel
is always encrypted, then turn on **Always Use HTTPS** and **HSTS**
(**SSL/TLS → Edge Certificates**): start with a six-month `max-age`, keep
`includeSubDomains` off unless every subdomain is HTTPS, and leave preload off
until the zone has been stable for a while. HSTS is a one-way switch — browsers
remember it for the `max-age` you set.

## 4. Tune caching and security

The report endpoints must never be cached or abused:

- **Cache rules** — bypass cache for `/api/*` and `/api/report-image`; cache only
  static Next.js assets (`/_next/static/*`).
- **Rate limiting** — add a rule for `POST /api/generate` (and `/api/wrapped`,
  the other render endpoint) so a burst never reaches the queue. The free plan
  allows **one** rule, a fixed 10-second period and a 10-second mitigation
  timeout; the live instance uses `2 requests / 10 s` per IP, which is
  `12 renders/min` — well under the app-side `RATE_LIMIT_GENERATE_MAX=30`
  because renders are CPU-heavy and each one costs source API quota. Paid plans
  can use longer periods and add a second rule for `POST /api/validate`
  (e.g. 30/min). Application limits still enforce their own 429 when Cloudflare
  is bypassed.
- **Bot protection** — the live instance relies on those limits plus the WAF
  managed ruleset; Turnstile is wired in the app and image
  (`TURNSTILE_SITE_KEY` repository variable + `TURNSTILE_SECRET_KEY` on the
  host) but stays off while the limits are enough. Turn it on by setting both.
  If the instance is only for you, a Zero Trust Access policy in front of the
  hostname is the stronger option.
- **Turnstile** — protect the generate form on a public instance so anonymous
  visitors cannot loop requests. Create a **Managed** widget for the production
  hostname in the Cloudflare dashboard, put its site key in the repository
  variable `TURNSTILE_SITE_KEY` (the CD build passes it as
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, because Next inlines it at build time) and
  its secret in `/srv/story-report/.env` as `TURNSTILE_SECRET_KEY`. With only
  the secret set the API rejects every request, because the form cannot produce a
  token; with neither set the check is skipped. Application-side limits (rate
  limits, body caps, disk budget) protect the container even when Cloudflare is
  bypassed — see [deployment.md](./deployment.md#abuse-protection).
- **Response headers** — Cloudflare adds HSTS from the SSL/TLS panel. The Next
  app sends `X-Content-Type-Options: nosniff` and
  `Referrer-Policy: strict-origin-when-cross-origin` for every route
  (`web/next.config.mjs`), so direct access to the container gets them too. Do
  not duplicate them in a Transform Rule.
- **WAF** — enable the managed ruleset; block obvious scanners.
- **Bot Fight Mode** is optional; it can interfere with legitimate link previews
  from social platforms.
- **Access (optional)** — if the instance is only for you, add a Zero Trust
  Access policy (email OTP or Google) in front of the hostname instead of making
  it public.

## 5. Verify

```bash
curl -fsS https://report.example.com/api/health | jq '{ok, queue, storage, metrics}'
curl -sSI https://report.example.com/api/health | grep -iE 'cache-control|strict-transport|cf-cache-status'
```

Then generate a report in the browser and confirm the preview PNG loads with
`Cache-Control: no-store`. A burst above the configured limit must answer `429`
with `Retry-After` instead of queueing:

```bash
for i in $(seq 1 40); do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST \
    -H 'Content-Type: application/json' -d '{}' \
    https://report.example.com/api/generate
done | sort | uniq -c
```

Expect a mix of `400` and `429`; the first `429` arrives at the 31st request with
the default `RATE_LIMIT_GENERATE_MAX=30`. HSTS is only sent over HTTPS and only
after the edge setting is saved — check it on a fresh connection
(`curl -sSI https://…` sends no cached policy).

The app-side limiter keys each bucket on the client address the edge wrote:
`CF-Connecting-IP` first, then `X-Real-IP`, then the **rightmost**
`X-Forwarded-For` hop. The leftmost `X-Forwarded-For` value is caller-supplied and
is never used, so a spoofed header cannot mint a fresh bucket. Keep the app
reachable only through the tunnel (`deploy/docker-compose.yml` publishes no port),
otherwise a direct caller can set `CF-Connecting-IP` itself.

## 6. Operate

- Keep `cloudflared` and the app on `restart: unless-stopped`.
- Point an uptime monitor at `/api/health`; alert when `ok` is false, when
  `storage.bytes` approaches `storage.maxBytes`, or when `metrics.p95Ms` stays
  high. The blackbox-exporter rule set is in
  [deployment.md](./deployment.md#uptime-monitoring).
- Back up `/srv/story-report/.env` outside the repository.
- Watch disk usage: every web render writes `generated/runs/<runId>/report.png`,
  `report.json` and `assets/*` (the CLI writes to `generated/`). Run directories
  older than `REPORT_RUN_TTL_HOURS` are swept automatically, and
  `REPORT_MAX_RUNS` / `REPORT_MAX_DISK_MB` evict the oldest runs before a new
  render writes anything.

## Trade-offs

- The home server is the availability boundary: ISP outage, power loss or a
  reboot takes the site down.
- Cloudflare's terms discourage serving large media through the free tier; the
  report PNG is small, but do not turn the tunnel into a general file host.
- If traffic grows, move the container to a VPS or a container platform and keep
  the same tunnel/hostname — see [roadmap.md](./roadmap.md).

## Split: landing page on Cloudflare Pages, app on the tunnel

The landing page at `/` is static, so it does not need to sit behind the home
server. The generator (Node.js, Typst, disk writes) stays on the tunnel; the
marketing page moves to Cloudflare Pages, which adds CDN caching, preview
deployments and protection from origin downtime:

```text
landing (Cloudflare Pages)  ->  app (Cloudflare Tunnel -> container)
```

`npm run landing:export` builds the web app and copies the prerendered `/` page,
its `_next/static` assets and `web/public` into `web-landing/dist` — a plain
directory Pages can serve. The API/route handlers are not part of that bundle;
the page links to the generator through `NEXT_PUBLIC_APP_URL`.

### Repository side (already wired)

| Setting | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | repository variable `APP_URL` | Absolute URL of the generator (e.g. `https://app.example.com`); without it the buttons link to `/app` on the same origin |
| `NEXT_PUBLIC_SITE_URL` | repository variable `SITE_URL` | Public origin of the landing page; makes the canonical and `og:url` absolute (also a CD build arg, falling back to `https://storyreport.sighmonk.com`) |
| `CLOUDFLARE_API_TOKEN` | repository secret | API token with the **Cloudflare Pages: Edit** permission |
| `CLOUDFLARE_ACCOUNT_ID` | repository secret | Cloudflare account id |
| `PAGES_PROJECT` | repository variable | Pages project name (defaults to `story-report-landing`) |

`.github/workflows/pages.yml` builds and exports the landing on every pull
request and push to `main`. Deployments are skipped with a notice while the two
secrets are missing, so the workflow never blocks a merge.

### One-time setup (account owner)

1. Put the app behind the tunnel first: `deploy/docker-compose.yml` with the
   hostname you want to use for the generator (e.g. `app.example.com`).
2. Create the Pages project: **Workers & Pages → Create → Pages → Direct
   upload**, name it `story-report-landing` (or set `PAGES_PROJECT`), and set
   its production branch to `main`.
3. Create an API token with **Cloudflare Pages: Edit** and add it, with the
   account id, as the two repository secrets above. Add `APP_URL` and
   `SITE_URL` as repository variables.
4. Attach the custom domain (apex or `www`) to the Pages project and keep the
   `www` ↔ apex redirect consistent. Keep DNS records for the tunnel hostname.
5. Run the workflow once from the **Actions** tab (`workflow_dispatch`) and
   check that the **Get Started** button opens the app hostname.

### Pull-request previews

The workflow passes the branch name to `wrangler pages deploy --branch`, so
non-`main` builds create a Pages *preview* deployment. The preview URL appears in
the workflow log; add it to a comment on the pull request when reviewing design
changes. Preview deployments are not required for merging.

### Cache headers

`scripts/export-landing.js` writes a `_headers` file next to the bundle:
`_next/static/*` is immutable for a year, `index.html` revalidates on every
request, and the defaults add `X-Content-Type-Options` and `Referrer-Policy`.
Page rules in Cloudflare are not required.

### Verify the export locally

```bash
NEXT_PUBLIC_APP_URL=https://app.example.com \
NEXT_PUBLIC_SITE_URL=https://example.com \
npm run landing:export

npx wrangler pages dev web-landing/dist    # or: python -m http.server -d web-landing/dist
```

The script fails if the built page still links to `/app` (a build made without
`NEXT_PUBLIC_APP_URL`) or if a `/_next/...` file referenced by the HTML was not
copied.

