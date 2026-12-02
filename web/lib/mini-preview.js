/**
 * Text for the floating mini-preview shown on phones, where the real preview
 * column sits below the form. Pure so it can be unit tested.
 */

import { RENDER_PHASE, formatElapsed, isBusy } from './render-phase.js';

/**
 * @returns {{tone: 'busy'|'ready'|'error'|'hidden', text: string, label: string}}
 */
export function miniPreviewModel({ phase, elapsedMs = 0, imageUrl = null, error = '' } = {}) {
  if (phase === RENDER_PHASE.error) {
    return {
      tone: 'error',
      text: error || 'The render failed.',
      label: 'Render failed — show the retry action',
    };
  }
  if (phase === RENDER_PHASE.success) {
    if (!imageUrl) return { tone: 'hidden', text: '', label: '' };
    return { tone: 'ready', text: 'Report ready', label: 'Report ready — show preview' };
  }
  if (!isBusy(phase)) return { tone: 'hidden', text: '', label: '' };
  if (phase === RENDER_PHASE.queued) {
    return {
      tone: 'busy',
      text: 'Waiting for a render slot',
      label: 'Waiting for a render slot — show the progress panel',
    };
  }
  const verb = phase === RENDER_PHASE.checking ? 'Checking the account…' : 'Rendering…';
  return {
    tone: 'busy',
    text: `${verb} ${formatElapsed(elapsedMs)}`,
    label: `${verb} ${formatElapsed(elapsedMs)} — show the progress panel`,
  };
}
