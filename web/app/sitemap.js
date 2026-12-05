import { resolveSiteUrl } from '../lib/site-url';

// The six public routes. Everything under /api is excluded in robots.js and is
// scoped to the caller's sr_run cookie anyway, so it must never be indexed.
export const dynamic = 'force-static';

const PUBLIC_ROUTES = ['/', '/app', '/stats', '/wrapped', '/privacy', '/terms'];

export default function sitemap() {
  const siteUrl = resolveSiteUrl();
  return PUBLIC_ROUTES.map((route) => ({
    url: new URL(route, siteUrl).href,
    changeFrequency: route === '/' ? 'weekly' : 'monthly',
    priority: route === '/' ? 1 : 0.8,
  }));
}
