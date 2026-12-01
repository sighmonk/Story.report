/**
 * Small state machine for the generator's render panel.
 *
 * idle -> checking -> rendering -> success | error
 *                        \-> queued (the render queue is full, 429)
 *
 * Keeping the transitions in one pure reducer means the panel, the buttons and
 * the accessibility announcements all read the same phase instead of a mix of
 * booleans and status strings.
 */

export const RENDER_PHASE = {
  idle: 'idle',
  checking: 'checking',
  rendering: 'rendering',
  queued: 'queued',
  success: 'success',
  error: 'error',
};

const BUSY = new Set([RENDER_PHASE.checking, RENDER_PHASE.rendering, RENDER_PHASE.queued]);

/** True while a request is in flight, whatever its stage. */
export function isBusy(phase) {
  return BUSY.has(phase);
}

/** Applies one event to the current phase; unknown events are ignored. */
export function reduceRenderPhase(phase, event) {
  switch (event && event.type) {
    case 'reset':
      return RENDER_PHASE.idle;
    case 'check-start':
      return isBusy(phase) ? phase : RENDER_PHASE.checking;
    case 'check-end':
      return phase === RENDER_PHASE.checking ? RENDER_PHASE.idle : phase;
    case 'render-start':
      return RENDER_PHASE.rendering;
    case 'render-queued':
      return RENDER_PHASE.queued;
    case 'render-inflight':
      // A superseding render is still working; the panel keeps spinning.
      return RENDER_PHASE.rendering;
    case 'render-done':
      return RENDER_PHASE.success;
    case 'render-error':
      return RENDER_PHASE.error;
    default:
      return phase;
  }
}

/** `ss`, `m ss` — tabular and short enough for a narrow panel. */
export function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, '0')}s` : `${seconds}s`;
}

/** When the panel starts offering guidance instead of only spinning. */
export const STILL_WORKING_MS = 30000;

export function shouldShowStillWorking(elapsedMs) {
  return Number(elapsedMs) >= STILL_WORKING_MS;
}

/**
 * `Retry-After` is seconds (or an HTTP date, which the queue never sends).
 * Returns null when the header is missing or unusable.
 */
export function parseRetryAfter(header) {
  const seconds = Number.parseInt(String(header ?? ''), 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

// The server returns one JSON response per render, so the panel cannot know the
// real stage. Rotate honest hints instead of inventing a progress bar.
export const PROGRESS_HINTS = [
  'Fetching your listens from the provider…',
  'Collecting artwork for the mosaic…',
  'Compiling the 1080×1920 image with Typst…',
  'Writing the PNG for this browser…',
];

export function progressHint(index = 0) {
  const safe = Math.abs(Math.trunc(Number(index) || 0));
  return PROGRESS_HINTS[safe % PROGRESS_HINTS.length];
}
