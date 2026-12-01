# Roadmap

Planned work is tracked as GitHub issues. This page summarises the direction and
records why the current stack was kept.

## v2.0 — Public launch

| Theme | Issue label | Summary |
| --- | --- | --- |
| Landing page | `area: website` | Product showcase with example reports, short GIFs of the flow and a single **Get Started** call to action that opens the generator |
| Data sources | `area: integrations` | ListenBrainz as the primary source with no API key and Last.fm kept as a legacy option (#44); additional providers (Libre.fm, Maloja) behind the same adapter interface |
| Analytics | `area: analytics` | A statistics tab with genre clouds, trends and heatmaps; a yearly wrapped report |
| Sharing | `area: sharing` | Native share actions for Instagram Stories, X and copy-link |

Last.fm OAuth sign-in is no longer planned: `auth.*` stays free, but every read
method needs a Pro-backed key, so signing in would not make a report possible.

## Stack assessment

- **Typst stays.** It produces a deterministic 1080×1920 PNG from a single text
  template, needs no browser, and is fast enough to render on demand. The
  alternative (headless Chromium via Puppeteer) is heavier, more fragile in
  containers and slower to start. The cost of Typst is that the binary and the
  font catalogue must be present in the image — already handled by the
  `Dockerfile`.
- **Next.js 16 with the App Router is current.** The framework upgrade and the
  full Pages Router migration are done: every page and API route is an App Router
  entry (`web/app/*`), the generator UI is a client component, and the route
  handlers keep the previous behaviour. The remaining weak link in this layer is
  not the router but the render coupling described in the next point.
- **Split rendering from the web layer before opening the instance to the
  public.** Today the UI spawns `index.js` and every run writes to the same
  `generated/` directory, serialised by an in-process queue. That is fine for a
  single user; multiple concurrent visitors need a job queue, one output
  directory per render and object storage for the results.
- **Cloudflare Pages cannot host the app** (Node process, Typst binary, local
  file writes). Cloudflare Tunnel keeps the current server reachable on a custom
  domain; a static landing page can still live on Pages and link to it.

## Later

- Multiple report templates and additional output formats (PDF, SVG).
- Scheduled generation (cron) with email or webhook delivery.
- Share links with short-lived storage so recipients can view a report without an
  account.
- Localisation once the interface is stable.
