/**
 * Pure helpers for the share actions in the preview panel. Anything that needs
 * a browser (clipboard, navigator.share, window.open) lives in the component so
 * these functions stay testable under `node --test`.
 */

// No domain-shaped token: X would autolink "Story.report" to a third-party
// site and attach a card for it. The only link in a post is the intent URL.
export const SHARE_TEXT = 'My month in music, made with Story report';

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
 * Instagram has no public API for story posting; the report is handed to it
 * through the system share sheet from the preview panel.
 */

/** Download filename for a report, dated so repeated downloads do not clash. */
export function reportFilename(date = new Date(), page = 1, total = 1) {
  const day = date.toISOString().slice(0, 10);
  const pages = Number.parseInt(String(total ?? ''), 10);
  const index = Number.parseInt(String(page ?? ''), 10);
  // A one-page report keeps the old name; a longer report says which page this
  // file is, so downloading the whole story does not overwrite itself.
  const suffix = pages > 1 ? `-p${index >= 1 ? index : 1}` : '';
  return `story-report-${day}${suffix}.png`;
}

/**
 * Download URL for the rendered report, derived from the preview URL.
 *
 * `/api/report-image` answers the PNG inline for the preview; `?download=1`
 * adds a `Content-Disposition` so the browser saves it natively. A synthetic
 * click on a `blob:` URL is treated as a navigation by iOS WebKit, which ends
 * on "This page couldn't load" even though the file was saved.
 */
export function reportDownloadUrl(imageUrl) {
  if (!imageUrl) return null;
  const url = new URL(imageUrl, 'https://story.report');
  url.searchParams.set('download', '1');
  return `${url.pathname}${url.search}`;
}

/**
 * Display names are free text, so one shaped like a domain ("Story.report")
 * would be autolinked the same way. Break the dot so the token stays plain.
 */
function neutraliseDomains(value) {
  return value
    .replace(/([a-z0-9-]+)\.(?=[a-z]{2,}\b)/gi, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Share text, optionally prefixed with the report's display name. */
export function buildShareText({ displayName } = {}) {
  const name = neutraliseDomains(displayName || '');
  return name ? `${name} — ${SHARE_TEXT.charAt(0).toLowerCase()}${SHARE_TEXT.slice(1)}` : SHARE_TEXT;
}

/**
 * Payload for `navigator.share`. Built from the PNG prefetched after a render so
 * the call can run before the first `await` and keep the click gesture that iOS
 * Safari requires. Returns null when nothing has been cached yet, which tells
 * the caller to fetch the image first.
 */
export function buildNativeSharePayload(file, { displayName } = {}) {
  if (!file) return null;
  return { files: [file], text: buildShareText({ displayName }) };
}
