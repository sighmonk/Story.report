import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  PROGRESS_HINTS,
  RENDER_PHASE,
  formatElapsed,
  isBusy,
  parseRetryAfter,
  progressHint,
  reduceRenderPhase,
  shouldShowStillWorking,
} from './render-phase.js';

const { idle, checking, rendering, queued, success, error } = RENDER_PHASE;

describe('reduceRenderPhase', () => {
  it('walks the happy path', () => {
    let phase = idle;
    phase = reduceRenderPhase(phase, { type: 'check-start' });
    assert.equal(phase, checking);
    phase = reduceRenderPhase(phase, { type: 'check-end' });
    assert.equal(phase, idle);
    phase = reduceRenderPhase(phase, { type: 'render-start' });
    assert.equal(phase, rendering);
    phase = reduceRenderPhase(phase, { type: 'render-done' });
    assert.equal(phase, success);
  });

  it('keeps rendering when a superseding render takes over', () => {
    assert.equal(reduceRenderPhase(rendering, { type: 'render-inflight' }), rendering);
  });

  it('reports a full queue and a failure', () => {
    assert.equal(reduceRenderPhase(rendering, { type: 'render-queued' }), queued);
    assert.equal(reduceRenderPhase(rendering, { type: 'render-error' }), error);
  });

  it('never starts a check while busy', () => {
    assert.equal(reduceRenderPhase(rendering, { type: 'check-start' }), rendering);
    assert.equal(reduceRenderPhase(queued, { type: 'check-start' }), queued);
  });

  it('resets and ignores unknown events', () => {
    assert.equal(reduceRenderPhase(error, { type: 'reset' }), idle);
    assert.equal(reduceRenderPhase(rendering, { type: 'nope' }), rendering);
    assert.equal(reduceRenderPhase(rendering, null), rendering);
  });
});

describe('isBusy', () => {
  it('covers checking, rendering and queued only', () => {
    assert.equal(isBusy(checking), true);
    assert.equal(isBusy(rendering), true);
    assert.equal(isBusy(queued), true);
    assert.equal(isBusy(idle), false);
    assert.equal(isBusy(success), false);
    assert.equal(isBusy(error), false);
  });
});

describe('formatElapsed', () => {
  it('shows seconds under a minute and minutes above', () => {
    assert.equal(formatElapsed(0), '0s');
    assert.equal(formatElapsed(999), '0s');
    assert.equal(formatElapsed(59000), '59s');
    assert.equal(formatElapsed(61000), '1m 01s');
    assert.equal(formatElapsed(900000), '15m 00s');
  });

  it('never goes negative', () => {
    assert.equal(formatElapsed(-5), '0s');
  });
});

describe('shouldShowStillWorking', () => {
  it('switches at 30 seconds', () => {
    assert.equal(shouldShowStillWorking(29999), false);
    assert.equal(shouldShowStillWorking(30000), true);
  });
});

describe('parseRetryAfter', () => {
  it('reads whole seconds and rejects junk', () => {
    assert.equal(parseRetryAfter('5'), 5);
    assert.equal(parseRetryAfter('0'), null);
    assert.equal(parseRetryAfter('-2'), null);
    assert.equal(parseRetryAfter('later'), null);
    assert.equal(parseRetryAfter(null), null);
  });
});

describe('progressHint', () => {
  it('rotates and wraps', () => {
    assert.equal(progressHint(0), PROGRESS_HINTS[0]);
    assert.equal(progressHint(PROGRESS_HINTS.length), PROGRESS_HINTS[0]);
    assert.equal(progressHint(3), PROGRESS_HINTS[3]);
  });
});
