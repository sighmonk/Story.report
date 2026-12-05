/**
 * Short-lived cache for an expensive directory measurement.
 *
 * `/api/health` is polled by the container healthcheck and by uptime monitors,
 * and every call used to walk every file under `generated/runs/`. A TTL makes
 * the cost independent of the request rate (one walk per window at most) while
 * keeping `storage.bytes` fresh enough for the budget alerts.
 */
export function createUsageCache({ ttlMs = 15_000, now = () => Date.now() } = {}) {
  let cached = null;
  let inFlight = null;

  return async function readUsage(load) {
    if (cached && now() - cached.at < ttlMs) return cached.value;
    if (inFlight) return inFlight;

    inFlight = load()
      .then((value) => {
        cached = { at: now(), value };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}
