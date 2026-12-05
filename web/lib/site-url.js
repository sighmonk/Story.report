/**
 * Absolute origin for canonical and Open Graph URLs.
 *
 * `metadataBase` comes from `NEXT_PUBLIC_SITE_URL`, which Next.js inlines when
 * the web app is built. A production image built without that variable used to
 * fall back to `http://localhost:3000`, so every page advertised a localhost
 * og:image and had no canonical URL at all. The public origin of the deployed
 * site is the fallback, so a missing variable can no longer produce that.
 */

export const DEFAULT_SITE_URL = 'https://storyreport.sighmonk.com';

export function resolveSiteUrl(raw = process.env.NEXT_PUBLIC_SITE_URL) {
  const value = String(raw ?? '').trim();
  if (value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url;
    } catch {
      // A malformed value falls back to the public origin.
    }
  }
  return new URL(DEFAULT_SITE_URL);
}
