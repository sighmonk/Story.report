/**
 * Pure helpers for the share actions in the preview panel. Anything that needs
 * a browser (clipboard, navigator.share, window.open) lives in the component so
 * these functions stay testable under `node --test`.
 */

export const SHARE_TEXT = 'My month in music, visualised with Story.report';

export const INSTAGRAM_STORY_SCHEME = 'instagram-stories://share';

/**
 * X/Twitter web intent. The report image is not hosted, so the link points at
 * the app instead of the PNG.
 */
export function buildXIntentUrl({ text = SHARE_TEXT, url }) {
  const params = new URLSearchParams();
  params.set('text', text);
  if (url) params.set('url', url);
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

/**
 * Instagram does not offer a public API for story posting; the supported path
 * is opening the app's story share sheet and attaching a saved image.
 */
export function buildInstagramStoryLink() {
  return `${INSTAGRAM_STORY_SCHEME}?source_application=story-report`;
}

/** Download filename for a report, dated so repeated downloads do not clash. */
export function reportFilename(date = new Date()) {
  return `story-report-${date.toISOString().slice(0, 10)}.png`;
}

/** Share text, optionally prefixed with the report's display name. */
export function buildShareText({ displayName } = {}) {
  const name = (displayName || '').trim();
  return name ? `${name} — ${SHARE_TEXT.charAt(0).toLowerCase()}${SHARE_TEXT.slice(1)}` : SHARE_TEXT;
}
