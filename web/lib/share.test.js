import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  SHARE_TEXT,
  buildNativeSharePayload,
  buildShareText,
  buildXIntentUrl,
  reportDownloadUrl,
  reportFilename,
} from './share.js';

describe('buildXIntentUrl', () => {
  it('encodes the share text and app URL', () => {
    const url = buildXIntentUrl({
      text: 'My month in music & more',
      url: 'https://story.report/app',
    });

    assert.equal(
      url,
      'https://twitter.com/intent/tweet?text=My+month+in+music+%26+more&url=https%3A%2F%2Fstory.report%2Fapp'
    );
  });

  it('omits the url parameter when no url is given', () => {
    const url = buildXIntentUrl({ text: 'hello' });

    assert.equal(url, 'https://twitter.com/intent/tweet?text=hello');
  });
});

describe('reportFilename', () => {
  it('is derived from the report date', () => {
    assert.equal(reportFilename(new Date('2026-02-03T10:20:30Z')), 'story-report-2026-02-03.png');
  });

  it('names the page once the report has more than one', () => {
    const date = new Date('2026-02-03T10:20:30Z');

    assert.equal(reportFilename(date, 1, 2), 'story-report-2026-02-03-p1.png');
    assert.equal(reportFilename(date, 2, 2), 'story-report-2026-02-03-p2.png');
    // A single page keeps the plain name even when the index is passed.
    assert.equal(reportFilename(date, 1, 1), 'story-report-2026-02-03.png');
  });
});

describe('reportDownloadUrl', () => {
  it('adds the download flag to the preview URL', () => {
    assert.equal(
      reportDownloadUrl('/api/report-image?ts=5'),
      '/api/report-image?ts=5&download=1'
    );
    assert.equal(reportDownloadUrl('/api/report-image'), '/api/report-image?download=1');
  });

  it('returns null when there is no rendered report', () => {
    assert.equal(reportDownloadUrl(null), null);
    assert.equal(reportDownloadUrl(''), null);
  });
});

describe('buildShareText', () => {
  it('falls back to the generic text', () => {
    assert.equal(buildShareText(), SHARE_TEXT);
    assert.equal(buildShareText({ displayName: '   ' }), SHARE_TEXT);
  });

  it('prefixes the display name when one is set', () => {
    assert.equal(buildShareText({ displayName: 'Maja' }), `Maja — ${SHARE_TEXT.charAt(0).toLowerCase()}${SHARE_TEXT.slice(1)}`);
  });

  // X autolinks a bare "word.tld" token and attaches a card for that domain,
  // so the post must carry no link other than the intent URL.
  const domainShaped = /(^|\s)[a-z0-9-]+\.(com|report|fm|app|io|dev|net)(\s|$)/i;

  it('contains no domain-shaped token', () => {
    assert.doesNotMatch(buildShareText(), domainShaped);
    assert.doesNotMatch(buildShareText({ displayName: 'Maja' }), domainShaped);
  });

  it('neutralises a domain-shaped display name', () => {
    assert.doesNotMatch(buildShareText({ displayName: 'Story.report' }), domainShaped);
    assert.doesNotMatch(buildShareText({ displayName: 'Maja from story.report' }), domainShaped);
    assert.equal(
      buildShareText({ displayName: 'Story.report' }),
      `Story report — ${SHARE_TEXT.charAt(0).toLowerCase()}${SHARE_TEXT.slice(1)}`
    );
  });
});

describe('buildNativeSharePayload', () => {
  it('returns null when the prefetch produced no file', () => {
    assert.equal(buildNativeSharePayload(null), null);
    assert.equal(buildNativeSharePayload(undefined, { displayName: 'Maja' }), null);
  });

  it('attaches the cached file and the share text', () => {
    const file = { name: 'story-report-2026-12-01.png', type: 'image/png' };

    assert.deepEqual(buildNativeSharePayload(file, { displayName: 'Maja' }), {
      files: [file],
      text: buildShareText({ displayName: 'Maja' }),
    });
  });
});
