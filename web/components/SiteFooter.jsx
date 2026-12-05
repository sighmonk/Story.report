import Link from 'next/link';

const linkStyle = { color: '#bdb7ab', textDecoration: 'none' };

// Shared footer for the generator, the statistics page and the legal pages. The
// landing page keeps its own larger footer; both link to /privacy and /terms.
export default function SiteFooter({ compact = false }) {
  return (
    <footer
      style={{
        margin: compact ? '0' : '24px auto 32px',
        padding: '18px 24px',
        borderTop: '1px solid #2a2a2a',
        color: '#8a8a8a',
        fontSize: '13px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        maxWidth: compact ? 'none' : '1080px',
      }}
    >
      <nav aria-label="Site" style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
        <Link href="/privacy" style={linkStyle}>
          Privacy
        </Link>
        <Link href="/terms" style={linkStyle}>
          Terms of use
        </Link>
        <a
          href="https://github.com/sighmonk/Story.report"
          target="_blank"
          rel="noopener noreferrer"
          style={linkStyle}
        >
          GitHub
        </a>
        <a
          href="https://github.com/sighmonk/Story.report/tree/main/docs"
          target="_blank"
          rel="noopener noreferrer"
          style={linkStyle}
        >
          Docs
        </a>
        <a
          href="https://github.com/sighmonk/Story.report/issues/new/choose"
          target="_blank"
          rel="noopener noreferrer"
          style={linkStyle}
        >
          Report a bug
        </a>
      </nav>
      {!compact && (
        <p style={{ margin: 0, lineHeight: 1.5 }}>
          Story.report is open source and not affiliated with MetaBrainz, Last.fm,
          Spotify or Instagram. Listening data comes from ListenBrainz, Libre.fm and
          MusicBrainz, from the Last.fm API when the legacy source is selected, or from a
          Spotify export you upload in your own browser.
        </p>
      )}
    </footer>
  );
}
