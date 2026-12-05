import { Inter_Tight, Instrument_Serif } from 'next/font/google';
import './globals.css';
import { resolveSiteUrl } from '../lib/site-url';

const sans = Inter_Tight({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

const display = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-display',
});

// Public origin of the deployed site. Set NEXT_PUBLIC_SITE_URL when the landing
// page is built for Cloudflare Pages so canonical and Open Graph URLs are
// absolute; without it the module falls back to the public origin instead of
// letting Next.js emit http://localhost:3000.
const siteUrl = resolveSiteUrl();

export const metadata = {
  metadataBase: siteUrl,
  alternates: { canonical: './' },
  title: 'Story.report — your month in music',
  description:
    'Turn a month of ListenBrainz listens (or Last.fm scrobbles) into a 1080×1920 Instagram Story: top artists, albums, tracks and tags, styled the way you want. Free and open source.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'Story.report — your month in music',
    description:
      'Turn a month of listening into a shareable Instagram Story, styled the way you want.',
    type: 'website',
    url: './',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Story.report — a month of listening as an Instagram Story',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Story.report — your month in music',
    description:
      'Turn a month of listening into a shareable Instagram Story, styled the way you want.',
    images: ['/opengraph-image.png'],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
