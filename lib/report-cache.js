/**
 * Whether a cached `report.json` was built for the period this run resolved.
 *
 * The web client sends an empty range for the default period, so the request
 * never carries the month that will actually be fetched. Only the child process
 * knows it, and without this check a run directory that survives a calendar
 * rollover keeps rendering the previous month from its cache.
 */

/** Epoch seconds of a range side, or `null` when the value is not a number. */
function rangePart(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function isCacheFreshForRange(cached, resolvedRange) {
  const cachedFrom = rangePart(cached?.monthRange?.from);
  const cachedTo = rangePart(cached?.monthRange?.to);
  const resolvedFrom = rangePart(resolvedRange?.from);
  const resolvedTo = rangePart(resolvedRange?.to);

  if (cachedFrom === null || cachedTo === null) return false;
  if (resolvedFrom === null || resolvedTo === null) return false;

  return cachedFrom === resolvedFrom && cachedTo === resolvedTo;
}
