import { Inter_Tight, Instrument_Serif } from 'next/font/google';
import './globals.css';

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
// page is built for Cloudflare Pages so canonical and Open Graph URLs are absolute.
function resolveSiteUrl() {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

const siteUrl = resolveSiteUrl();

export const metadata = {
  metadataBase: siteUrl || undefined,
  alternates: siteUrl ? { canonical: '/' } : undefined,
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
    url: siteUrl ? '/' : undefined,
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
