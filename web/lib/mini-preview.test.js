import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { miniPreviewModel } from './mini-preview.js';
import { RENDER_PHASE } from './render-phase.js';

describe('miniPreviewModel', () => {
  it('hides itself when idle, or successful without a preview', () => {
    assert.equal(miniPreviewModel({ phase: RENDER_PHASE.idle }).tone, 'hidden');
    assert.equal(miniPreviewModel({ phase: RENDER_PHASE.success, imageUrl: null }).tone, 'hidden');
  });

  it('counts the elapsed time while rendering', () => {
    const model = miniPreviewModel({ phase: RENDER_PHASE.rendering, elapsedMs: 42000 });
    assert.equal(model.tone, 'busy');
    assert.equal(model.text, 'Rendering… 42s');
    assert.match(model.label, /show the progress panel/);
  });

  it('describes the queue without inventing a countdown', () => {
    const model = miniPreviewModel({ phase: RENDER_PHASE.queued });
    assert.equal(model.tone, 'busy');
    assert.equal(model.text, 'Waiting for a render slot');
  });

  it('offers the finished report as the tap target', () => {
    const model = miniPreviewModel({ phase: RENDER_PHASE.success, imageUrl: '/api/report-image?ts=1' });
    assert.equal(model.tone, 'ready');
    assert.equal(model.text, 'Report ready');
    assert.equal(model.label, 'Report ready — show preview');
  });

  it('keeps the error message and points at the retry action', () => {
    const model = miniPreviewModel({ phase: RENDER_PHASE.error, error: 'The render failed (HTTP 503).' });
    assert.equal(model.tone, 'error');
    assert.equal(model.text, 'The render failed (HTTP 503).');
    assert.match(model.label, /retry/);
  });
});
