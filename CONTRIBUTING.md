# Contributing to Story.report

Thanks for your interest. This document describes how work is proposed, built,
reviewed and merged in this repository.

## Workflow

Every change follows the same path:

```text
issue -> branch -> implementation -> pull request -> merge
```

1. **Issue** — open (or pick) an issue that describes the problem and the expected
   outcome. Bug reports and feature requests use the issue templates.
2. **Branch** — create a short-lived branch from `main`:
   `feat/spotify-import`, `fix/mosaic-overflow`, `docs/cloudflare-guide`,
   `chore/update-deps`.
3. **Implementation** — keep the change focused on the issue. Update the relevant
   page in `docs/` when behaviour changes.
4. **Pull request** — reference the issue (`Closes #123`), fill in the pull request
   template, and make sure CI is green.
5. **Merge** — squash merge into `main`. The branch is deleted automatically and
   the container image plus deployment are produced from the merge commit.

`main` is protected: direct pushes are disabled, and the `Build & test` and
`Secret scan` checks must pass.

## Review policy

- Changes are authored and merged by the repository owner.
- Do **not** request a Copilot code review on pull requests, and do not add
  Copilot as a co-author. Commits are authored by the person who made the change.
- Never request a review from an automated agent; automate verification with CI
  instead.

## Commit messages

- Written in **English**.
- [Conventional Commits](https://www.conventionalcommits.org/) format:
  `type(scope): summary`.
  - Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`, `perf`, `build`.
  - Example: `feat(web): add secondary font selector`.
- Imperative mood, no trailing period, subject under 72 characters.
- Body explains *why*, not *what*, when the change is not obvious.

## Language

All code, comments, documentation, issue text, pull request descriptions and
commit messages are written in **English**. This keeps the project accessible to
contributors and keeps the history searchable.

## Local setup

```bash
npm install
npm --prefix web install
cp .env.example .env    # LASTFM_API_KEY, LASTFM_USERNAME
npm run web             # or: npm start
```

Node.js 20+, [Typst](https://typst.app/) on `PATH`, and, for the web UI, a
Last.fm API key.

## Before opening a pull request

```bash
node --check index.js
npm --prefix web run build
npm run example         # renders a sample report without credentials
```

CI runs the same checks, plus a secret scan over the full history.

## Code conventions

- Keep functions small and deterministic; aggregate every metric from the same
  scrobble window.
- The report stays 1080×1920 — layout changes belong in `generateTypstTemplate`
  (`index.js`).
- Keep `npm start` working as the primary CLI command.
- Never commit `.env`, `generated/`, `fonts/` or any credential.
- Prefer editing existing modules over adding new dependencies.

## Documentation

Behaviour changes require documentation changes:

| Change | Update |
| --- | --- |
| New feature or module | `README.md` features + `docs/architecture.md` |
| New environment variable | `.env.example`, `docs/development.md`, `AGENTS.md` |
| Deployment or CI change | `docs/deployment.md` |
| New data source or integration | `docs/roadmap.md`, `AGENTS.md` |

## Reporting security issues

Do not open a public issue for a vulnerability — follow [SECURITY.md](SECURITY.md).
