/**
 * The monthly report is one Instagram Story page per PNG, so a render can answer
 * with several pages. These helpers keep the page arithmetic and the page-aware
 * URLs in one place; the preview and the download link both use them.
 */

/** Largest page index the preview accepts, so a bad value can never loop. */
export const MAX_REPORT_PAGES = 20;

/** Reads the `pages` field of a response or the `X-Report-Pages` header. */
export function parseReportPages(value) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, MAX_REPORT_PAGES);
}

/** Keeps a page index inside `1…total`. */
export function clampReportPage(page, total = 1) {
  const last = Math.max(1, parseReportPages(total));
  const wanted = Number.parseInt(String(page ?? ''), 10);
  if (!Number.isInteger(wanted)) return 1;
  return Math.min(Math.max(wanted, 1), last);
}

/** The page a left/right arrow lands on, clamped at both ends. */
export function stepReportPage(page, delta, total = 1) {
  const current = clampReportPage(page, total);
  const wanted = Number.parseInt(String(delta ?? ''), 10) || 0;
  return clampReportPage(current + wanted, total);
}

/** `1 / 2`, the indicator next to the arrows. */
export function reportPageLabel(page, total = 1) {
  return `${clampReportPage(page, total)} / ${Math.max(1, parseReportPages(total))}`;
}

/**
 * The preview/download URL of one page. Page 1 keeps the bare URL so a
 * single-page report asks for exactly the same file as before.
 */
export function withReportPage(imageUrl, page = 1, total = 1) {
  if (!imageUrl) return null;
  const url = new URL(imageUrl, 'https://story.report');
  const wanted = clampReportPage(page, total);
  if (wanted > 1) url.searchParams.set('page', String(wanted));
  else url.searchParams.delete('page');
  return `${url.pathname}${url.search}`;
}
