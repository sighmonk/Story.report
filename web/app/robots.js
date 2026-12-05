import { resolveSiteUrl } from '../lib/site-url';

// The public pages; /api routes and the per-browser report endpoints are not
// crawlable. Cloudflare still prepends its own content-signals comment block
// to this file at the edge when that feature is on.
export const dynamic = 'force-static';

export default function robots() {
  const siteUrl = resolveSiteUrl();
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/'] }],
    sitemap: new URL('/sitemap.xml', siteUrl).href,
  };
}
