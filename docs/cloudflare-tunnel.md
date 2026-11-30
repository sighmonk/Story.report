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
is always encrypted.

## 4. Tune caching and security

The report endpoints must never be cached or abused:

- **Cache rules** — bypass cache for `/api/*` and `/api/report-image`; cache only
  static Next.js assets (`/_next/static/*`).
- **Rate limiting** — add a rule for `POST /api/generate` (e.g. 10 requests per
  minute per IP) and `POST /api/validate` (e.g. 30 per minute per IP). Rendering
  is CPU-heavy and each request costs Last.fm API quota.
- **Turnstile** — protect the generate form on a public instance so anonymous
  visitors cannot loop requests.
- **WAF** — enable the managed ruleset; block obvious scanners.
- **Bot Fight Mode** is optional; it can interfere with legitimate link previews
  from social platforms.
- **Access (optional)** — if the instance is only for you, add a Zero Trust
  Access policy (email OTP or Google) in front of the hostname instead of making
  it public.

## 5. Verify

```bash
curl -fsS https://report.example.com/api/health
```

Then generate a report in the browser and confirm the preview PNG loads with
`Cache-Control: no-store`.

## 6. Operate

- Keep `cloudflared` and the app on `restart: unless-stopped`.
- Point an uptime monitor at `/api/health`.
- Back up `/srv/story-report/.env` outside the repository.
- Watch disk usage: every render writes `generated/report.png` and
  `generated/assets/*`.

## Trade-offs

- The home server is the availability boundary: ISP outage, power loss or a
  reboot takes the site down.
- Cloudflare's terms discourage serving large media through the free tier; the
  report PNG is small, but do not turn the tunnel into a general file host.
- If traffic grows, move the container to a VPS or a container platform and keep
  the same tunnel/hostname — see [roadmap.md](./roadmap.md).

## Alternative: static marketing site on Cloudflare Pages

The planned landing page (issues labelled `area: website`) can be a static site on
Cloudflare Pages, with the **Get Started** button pointing at the tunnel hostname.
That keeps marketing pages fast and CDN-cached while the generator stays on the
server.
