/**
 * Decision helpers for the generator screen. Keep them free of browser and
 * server APIs so they stay testable under `node --test`.
 */

/**
 * Whether `/api/generate` has to fetch from the provider instead of reusing the
 * cached `report.json` of this run.
 *
 * A cached report is only valid for the same account, the same source and the
 * default period: switching either inside one browser, asking for an explicit
 * range or losing `report.json` (retention) must all force a fresh fetch.
 * Colour/font changes deliberately keep the cache so they never hit the
 * provider again.
 */
export function decideForceFetch({
  forceFetch = false,
  hasReportJson = false,
  from = '',
  to = '',
  previousUsername = null,
  previousSource = null,
  username = '',
  source = 'listenbrainz',
} = {}) {
  if (forceFetch) return true;
  if (!hasReportJson) return true;
  if (from || to) return true;
  if (previousUsername !== username) return true;
  if (previousSource !== source) return true;
  return false;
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
