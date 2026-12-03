'use client';

import { Alert, Refresh, Spinner } from './icons';
import Tooltip from './Tooltip';
import {
  RENDER_PHASE,
  formatElapsed,
  shouldShowStillWorking,
} from '../lib/render-phase';

// Buttons are inline-styled like the rest of the component-local UI; the panel
// itself is styled by .render-progress in globals.css (media queries need CSS).
const retryButtonStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '8px 12px',
  borderRadius: '6px',
  border: '1px solid #333',
  background: '#2a2a2a',
  color: '#ddd',
  cursor: 'pointer',
  fontSize: '13px',
  fontWeight: '600',
};

const linkStyle = { color: '#00d9ff', fontSize: '13px' };

/**
 * Progress panel shown in the preview column while a render is in flight.
 * Elapsed time ticks in the parent; this component only formats it, so the
 * live region in the parent announces start/finish instead of every second.
 */
export default function RenderProgress({
  phase,
  elapsedMs = 0,
  hint = '',
  retryAfterSeconds = null,
  error = '',
  onRetry,
  healthUrl = '/api/health',
}) {
  if (phase === RENDER_PHASE.idle || phase === RENDER_PHASE.success) return null;

  if (phase === RENDER_PHASE.error) {
    return (
      <div className="render-progress render-progress--error" role="group" aria-label="Render failed">
        <div className="render-progress-head">
          <Alert size="1.1em" />
          <span>{error || 'The render failed.'}</span>
        </div>
        <div className="render-progress-actions">
          {onRetry && (
            <Tooltip label="Render the report again">
              <button type="button" onClick={onRetry} style={retryButtonStyle}>
                <Refresh />
                Retry
              </button>
            </Tooltip>
          )}
          <a href={healthUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
            Check server status
          </a>
        </div>
      </div>
    );
  }

  const queued = phase === RENDER_PHASE.queued;
  const stillWorking = !queued && shouldShowStillWorking(elapsedMs);

  return (
    <div
      className={`render-progress${queued ? ' render-progress--queued' : ''}`}
      role="group"
      aria-label={queued ? 'Waiting for a render slot' : 'Rendering the report'}
    >
      <div className="render-progress-head">
        <Spinner size="1.1em" />
        <span>
          {queued ? (
            retryAfterSeconds
              ? `Queue full — retrying is possible in about ${retryAfterSeconds}s.`
              : 'Queue full — the server is rendering another report.'
          ) : (
            <>
              {phase === RENDER_PHASE.checking ? 'Checking the account…' : 'Rendering your report…'}{' '}
              <span className="render-progress-time" aria-hidden="true">
                {formatElapsed(elapsedMs)}
              </span>
            </>
          )}
        </span>
      </div>

      {!queued && <p className="render-progress-hint">{hint}</p>}

      {stillWorking && (
        <p className="render-progress-hint">
          Still working — the first render for an account downloads artwork, and
          Typst compiles the image on the server.
        </p>
      )}

      {(queued || stillWorking) && (
        <div className="render-progress-actions">
          {onRetry && (
            <Tooltip label="Render the report again">
              <button type="button" onClick={onRetry} style={retryButtonStyle}>
                <Refresh />
                Retry
              </button>
            </Tooltip>
          )}
          <a href={healthUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
            Server status
          </a>
        </div>
      )}
    </div>
  );
}
