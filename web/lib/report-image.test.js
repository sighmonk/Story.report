import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { waitForReportImage } from './report-image.js';

function fakeImage() {
  return { onload: null, onerror: null, src: '' };
}

describe('waitForReportImage', () => {
  it('resolves true once the image decodes', async () => {
    const image = fakeImage();
    const result = waitForReportImage('/api/report-image?ts=1', {
      createImage: () => image,
      timeoutMs: 1000,
    });

    assert.equal(image.src, '/api/report-image?ts=1');
    image.onload();

    assert.equal(await result, true);
  });

  it('resolves false when the image fails to load', async () => {
    const image = fakeImage();
    const result = waitForReportImage('/api/report-image?ts=1', {
      createImage: () => image,
      timeoutMs: 1000,
    });

    image.onerror();

    assert.equal(await result, false);
  });

  it('resolves false when the image never answers', async () => {
    const result = waitForReportImage('/api/report-image?ts=1', {
      createImage: fakeImage,
      timeoutMs: 10,
    });

    assert.equal(await result, false);
  });

  it('resolves false when the factory throws', async () => {
    const result = waitForReportImage('/api/report-image?ts=1', {
      createImage: () => {
        throw new Error('no Image in this environment');
      },
    });

    assert.equal(await result, false);
  });
});
