'use client';

import { useEffect, useState } from 'react';

import { Alert, Close, Spinner } from './icons';
import { RENDER_PHASE } from '../lib/render-phase';
import { miniPreviewModel } from '../lib/mini-preview';

/**
 * Phone-only card in the corner of the form. On a narrow viewport the preview
 * column sits below the form, so a running render or a finished report would
 * otherwise be invisible; this card reports the phase and scrolls to the real
 * preview on tap. Styles live in globals.css (a media query is required).
 */
export default function MiniPreview({ phase, elapsedMs = 0, imageUrl = null, error = '', previewRef }) {
  const [dismissed, setDismissed] = useState(false);
  const [previewInView, setPreviewInView] = useState(false);
  const model = miniPreviewModel({ phase, elapsedMs, imageUrl, error });

  // A new render — or its outcome — brings the card back after a dismissal.
  useEffect(() => {
    setDismissed(false);
  }, [phase, imageUrl]);

  // Hide the card while the real preview is on screen (tablets, landscape).
  useEffect(() => {
    const node = previewRef?.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => setPreviewInView(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.15 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [previewRef]);

  if (model.tone === 'hidden' || dismissed || previewInView) return null;

  function showPreview() {
    const node = previewRef?.current;
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (node) {
      node.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
    setDismissed(true);
  }

  return (
    <div className={`mini-preview mini-preview--${model.tone}`} role="group" aria-label="Render status">
      <button type="button" className="mini-preview-main" onClick={showPreview} aria-label={model.label}>
        {model.tone === 'busy' && <Spinner size="1.1em" />}
        {model.tone === 'error' && <Alert size="1.1em" />}
        {model.tone === 'ready' && imageUrl && (
          <img className="mini-preview-thumb" src={imageUrl} alt="" width="1080" height="1920" />
        )}
        <span className="mini-preview-text">
          {model.text}
          {phase === RENDER_PHASE.success && model.tone === 'ready' && (
            <span className="mini-preview-badge">Ready</span>
          )}
        </span>
      </button>
      <button
        type="button"
        className="mini-preview-close"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss render status"
      >
        <Close size="0.95em" />
      </button>
    </div>
  );
}
