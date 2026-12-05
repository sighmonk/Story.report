/**
 * One shared "where do my listens come from" disclosure for the monthly
 * generator and the yearly wrapped page, so the import copy cannot drift.
 *
 * The links are external: ListenBrainz owns the import (Last.fm and Spotify),
 * and the long form lives in docs/faq.md.
 */

const IMPORT_URL = 'https://listenbrainz.org/settings/import/';
const SPOTIFY_PRIVACY_URL = 'https://www.spotify.com/account/privacy/';
const FAQ_URL =
  'https://github.com/sighmonk/Story.report/blob/main/docs/faq.md#how-do-i-import-my-listening-history';

const linkStyle = { color: '#00d9ff', textDecoration: 'underline', textUnderlineOffset: '2px' };

function ExternalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={linkStyle}>
      {children}
    </a>
  );
}

const paragraphStyle = { margin: 0, lineHeight: 1.55, color: '#c9c9c9' };
const strongStyle = { color: '#ececec' };

export default function ImportNote({ style }) {
  return (
    <details
      style={{
        border: '1px solid #2a2a2a',
        borderRadius: '8px',
        background: '#161616',
        padding: '10px 12px',
        fontSize: '12px',
        ...style,
      }}
    >
      <summary
        style={{
          cursor: 'pointer',
          color: '#bdb7ab',
          fontWeight: 600,
          fontSize: '12px',
          textTransform: 'none',
          letterSpacing: 0,
        }}
      >
        Where do my listens come from? Import your history
      </summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
        <p style={paragraphStyle}>
          Both the monthly report and the yearly deck read{' '}
          <strong style={strongStyle}>ListenBrainz</strong>. Import once, then keep
          scrobbling there.
        </p>
        <p style={paragraphStyle}>
          <strong style={strongStyle}>Last.fm</strong> — open{' '}
          <ExternalLink href={IMPORT_URL}>ListenBrainz → Import</ExternalLink>, choose Last.fm,
          enter your username and start the import. A year of scrobbles can take a while.
        </p>
        <p style={paragraphStyle}>
          <strong style={strongStyle}>Spotify</strong> — connect Spotify on the same import page
          (a verified MetaBrainz email is required), or request your{' '}
          <ExternalLink href={SPOTIFY_PRIVACY_URL}>extended streaming history</ExternalLink> and
          upload the JSON files there. If Spotify already scrobbles to Last.fm, use the Last.fm
          route instead.
        </p>
        <p style={paragraphStyle}>
          <strong style={strongStyle}>No import at all</strong> — pick{' '}
          <strong style={strongStyle}>Spotify export</strong> as the source above and upload the
          ZIP Spotify emails you: the page reads it in your browser and skips ListenBrainz
          entirely. Libre.fm accounts can be read directly the same way.
        </p>
        <p style={paragraphStyle}>
          Pick one source — importing the same history twice creates duplicate listens.{' '}
          <ExternalLink href={FAQ_URL}>Step-by-step import guide</ExternalLink>
        </p>
      </div>
    </details>
  );
}
