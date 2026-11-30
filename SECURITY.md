# Security policy

## Supported versions

Only the latest commit on `main` is supported. There are no maintained release
branches.

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Use one of these
private channels:

1. GitHub **Security → Advisories → Report a vulnerability** in this repository.
2. If advisories are unavailable, contact the maintainer through their GitHub
   profile.

Include the affected endpoint or file, reproduction steps, impact, and any
suggested fix. You can expect an acknowledgement within a few days and a fix or
mitigation in a follow-up release. Credit is given in the advisory unless you ask
otherwise.

## Secrets

- Credentials belong in `.env` (git-ignored) or in the deployment environment —
  never in the repository, issues, pull requests or logs.
- CI runs a secret scan over the full history on every pull request.
- If a credential is exposed, revoke and rotate it immediately (Last.fm API key,
  SSH key, tunnel token), then purge it from the history before pushing again.

## Scope

In scope:

- Command injection or path traversal in the API routes (`web/pages/api/*`).
- Leakage of API keys or session data.
- Denial of service through the rendering pipeline.
- Vulnerabilities in dependencies that affect the running container.

Out of scope:

- Issues that require an already-compromised server or admin access.
- Rate limiting of the public deployment — that is handled at the edge
  (see [docs/cloudflare-tunnel.md](docs/cloudflare-tunnel.md)).
- Reports generated from intentionally malicious Last.fm metadata.
