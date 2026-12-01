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

export const metadata = {
  title: 'Story.report — your month in music',
  description:
    'Turn a month of Last.fm scrobbles into a 1080×1920 Instagram Story: top artists, albums, tracks and tags, styled the way you want. Free and open source.',
  openGraph: {
    title: 'Story.report — your month in music',
    description:
      'Turn a month of Last.fm scrobbles into a shareable Instagram Story, styled the way you want.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Story.report — your month in music',
    description:
      'Turn a month of Last.fm scrobbles into a shareable Instagram Story, styled the way you want.',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
