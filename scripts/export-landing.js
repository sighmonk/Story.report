#!/usr/bin/env node
/**
 * Exports the prerendered landing page as a static bundle for Cloudflare Pages.
 *
 * The Next.js app also contains API route handlers, so it cannot use
 * `output: 'export'`. Instead this script takes the `/` page that `next build`
 * already prerenders and copies it, its `_next/static` assets and `web/public`
 * into `web-landing/dist`, which is a plain directory of files Pages can serve.
 *
 * Run with:
 *   NEXT_PUBLIC_APP_URL=https://app.example.com \
 *   NEXT_PUBLIC_SITE_URL=https://example.com npm run landing:export
 */
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const htmlPath = path.join(root, 'web', '.next', 'server', 'app', 'index.html');
const staticDir = path.join(root, 'web', '.next', 'static');
const publicDir = path.join(root, 'web', 'public');
const outDir = path.join(root, 'web-landing', 'dist');

if (!fs.existsSync(htmlPath)) {
  console.error('❌ web/.next/server/app/index.html is missing.');
  console.error('   Run `npm --prefix web run build` first (or use `npm run landing:export`).');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf8');

// NEXT_PUBLIC_APP_URL is inlined at build time, so a build made without it would
// ship links to /app on the Pages origin. Catch that before writing any output.
// The top bar also links to /stats and /wrapped on the app origin, so all three
// module links must be present.
const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim();
const appBase = (appUrl || '/app').replace(/\/+$/, '').replace(/\/app$/, '');
const moduleHrefs = [appUrl || '/app', `${appBase}/stats`, `${appBase}/wrapped`];
const missingHrefs = moduleHrefs.filter((href) => !html.includes(`href="${href}"`));
if (missingHrefs.length > 0) {
  console.error(`❌ The built landing page has no links to ${missingHrefs.join(', ')}.`);
  console.error('   Rebuild with NEXT_PUBLIC_APP_URL set (see docs/cloudflare-tunnel.md).');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'index.html'), html);
fs.cpSync(staticDir, path.join(outDir, '_next', 'static'), { recursive: true });
if (fs.existsSync(publicDir)) {
  fs.cpSync(publicDir, outDir, { recursive: true });
}

// The App Router turns web/app/icon.svg into the /icon.svg route and the build
// stores it as a hashed file in _next/static/media. A static host has no route
// handler, so publish a copy where the <link rel="icon"> points.
const mediaDir = path.join(staticDir, 'media');
const iconFile = fs.existsSync(mediaDir)
  ? fs.readdirSync(mediaDir).find((name) => /^icon\..*\.svg$/.test(name))
  : undefined;
if (iconFile) {
  fs.copyFileSync(path.join(mediaDir, iconFile), path.join(outDir, 'icon.svg'));
}

// Social preview and PNG icons live in web/public and are referenced from the
// metadata in web/app/layout.jsx. Fail here instead of shipping a card-less page.
const SOCIAL_ASSETS = ['opengraph-image.png', 'icon-512.png', 'apple-icon.png'];
const missingSocial = SOCIAL_ASSETS.filter((name) => !fs.existsSync(path.join(outDir, name)));
if (missingSocial.length > 0) {
  console.error('❌ The social assets are missing from web/public:');
  missingSocial.forEach((name) => console.error(`   ${name}`));
  console.error('   Run `npm run social` to regenerate them.');
  process.exit(1);
}
if (!html.includes('property="og:image"')) {
  console.error('❌ The built landing page has no og:image tag; check web/app/layout.jsx.');
  process.exit(1);
}
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
if (siteUrl) {
  const expectedImage = new URL('opengraph-image.png', siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`).href;
  if (!html.includes(expectedImage)) {
    console.error(`❌ og:image is not absolute (${expectedImage}); rebuild with NEXT_PUBLIC_SITE_URL set.`);
    process.exit(1);
  }
}

// The prerendered HTML addresses assets with absolute /_next/... paths. Fail
// loudly if a referenced file is missing, so a change in the build output layout
// cannot silently ship a broken page.
const extraPages = ['privacy', 'terms'];
const serverAppDir = path.join(root, 'web', '.next', 'server', 'app');
for (const page of extraPages) {
  // Static routes are emitted as <page>.html (or <page>/index.html); publish them
  // as directories so the footer links work on the Pages host too.
  const candidates = [
    path.join(serverAppDir, `${page}.html`),
    path.join(serverAppDir, page, 'index.html'),
  ];
  const source = candidates.find((file) => fs.existsSync(file));
  if (!source) {
    console.error(`❌ web/.next/server/app/${page}.html is missing; run the web build first.`);
    process.exit(1);
  }
  fs.mkdirSync(path.join(outDir, page), { recursive: true });
  fs.copyFileSync(source, path.join(outDir, page, 'index.html'));
}

const htmlFiles = [html, ...extraPages.map((page) => fs.readFileSync(path.join(outDir, page, 'index.html'), 'utf8'))];
const assetRefs = [
  ...new Set(
    htmlFiles.flatMap((file) =>
      [...file.matchAll(/(?:href|src)="(\/_next\/[^"]+)"/g)].map((match) => match[1])
    )
  ),
];
const missing = assetRefs.filter((ref) => !fs.existsSync(path.join(outDir, ref)));

if (missing.length > 0) {
  console.error('❌ The exported index.html references files that were not copied:');
  missing.forEach((ref) => console.error(`   ${ref}`));
  process.exit(1);
}

fs.writeFileSync(
  path.join(outDir, '_headers'),
  [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    '/_next/static/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/index.html',
    '  Cache-Control: public, max-age=0, must-revalidate',
    '',
  ].join('\n')
);

console.log(`✅ Static landing exported to ${path.relative(root, outDir)} (${assetRefs.length} asset references ok)`);
console.log(`   Module links point at: ${moduleHrefs.join(', ')}`);
