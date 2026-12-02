/**
 * Decision helpers for the generator screen. Keep them free of browser and
 * server APIs so they stay testable under `node --test`.
 */

/**
 * Whether `/api/generate` has to fetch from the provider instead of reusing the
 * cached `report.json` of this run.
 *
 * A cached report is only valid for the same account, the same source and the
 * same period: switching either inside one browser, changing the selected
 * month/range or losing `report.json` (retention) must all force a fresh fetch.
 * Colour/font/module changes deliberately keep the cache so they never hit the
 * provider again — which is why an explicit `from`/`to` is only a fetch trigger
 * when it differs from the range the cached report was built from.
 */
export function decideForceFetch({
  forceFetch = false,
  hasReportJson = false,
  from = '',
  to = '',
  previousFrom = null,
  previousTo = null,
  previousUsername = null,
  previousSource = null,
  username = '',
  source = 'listenbrainz',
} = {}) {
  if (forceFetch) return true;
  if (!hasReportJson) return true;
  if (normalizeRangePart(from) !== normalizeRangePart(previousFrom)) return true;
  if (normalizeRangePart(to) !== normalizeRangePart(previousTo)) return true;
  if (previousUsername !== username) return true;
  if (previousSource !== source) return true;
  return false;
}

/** Trims a `YYYY-MM-DD` (or empty) range part so "  " and "" compare equal. */
function normalizeRangePart(value) {
  return String(value ?? '').trim();
}

/**
 * The settings that decide *which* listens a report is built from. A change to
 * any of them needs a provider fetch; colours, fonts, modules and the word count
 * only re-render the cached report.
 */
export function dataSignature({ source = 'listenbrainz', username = '', customDateRange = false, from = '', to = '' } = {}) {
  const range = customDateRange ? `${from || ''}..${to || ''}` : 'default';
  return `${source}|${username.trim()}|${range}`;
}

/** True when moving from `previous` to `next` needs new data from the provider. */
export function requiresDataFetch(previous, next) {
  return dataSignature(previous) !== dataSignature(next);
}
