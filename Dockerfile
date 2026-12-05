# syntax=docker/dockerfile:1
# Story.report: Node 20 + Typst (PNG rendering) + Next.js web UI.
#
# Usage:
#   docker build -t story-report .
#   docker run --rm -p 3000:3000 --env-file .env -v "$PWD/generated:/app/generated" story-report
#
# Versions can be overridden at build time, e.g.:
#   docker build --build-arg TYPST_VERSION=0.15.1 -t story-report .
# The public Turnstile site key is inlined into the client bundle, so it must be
# present at build time as well:
#   docker build --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY=0x4AAA... -t story-report .
# NEXT_PUBLIC_SITE_URL makes canonical and Open Graph URLs absolute; the app
# falls back to its public origin when it is empty.
ARG NODE_VERSION=20
ARG TYPST_VERSION=0.15.1

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV DEBIAN_FRONTEND=noninteractive

# --- Typst (static musl binary) ---
FROM base AS typst
ARG TYPST_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends curl xz-utils ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL "https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-x86_64-unknown-linux-musl.tar.xz" -o /tmp/typst.tar.xz \
 && tar -xJf /tmp/typst.tar.xz -C /tmp \
 && install -m 0755 /tmp/typst-x86_64-unknown-linux-musl/typst /usr/local/bin/typst \
 && typst --version

# --- dependencies (root CLI + web UI) ---
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY web/package.json web/package-lock.json ./web/
RUN npm --prefix web ci

# --- build Next.js ---
FROM deps AS build
# NEXT_PUBLIC_* variables are inlined at build time; the companion secret
# (TURNSTILE_SECRET_KEY) stays a runtime environment variable.
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY}
ARG NEXT_PUBLIC_SITE_URL=""
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
COPY . .
RUN npm --prefix web run build
# Bundle Google Fonts so Typst can render a rich catalog without system fonts.
RUN node scripts/fetch-fonts.js

# --- runtime ---
FROM base AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates fonts-dejavu-core fonts-liberation2 fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=typst /usr/local/bin/typst /usr/local/bin/typst
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/web/node_modules ./web/node_modules
COPY . .
COPY --from=build /app/web/.next ./web/.next
COPY --from=build /app/fonts ./fonts
RUN mkdir -p /app/generated/assets && chown -R node:node /app
USER node
EXPOSE 3000
# Next.js starts from /app/web; process.cwd() resolves to /app, where the
# generator looks for .env and generated/.
WORKDIR /app/web
CMD ["npm", "run", "start"]
