// Structured JSON logs without credentials. Route handlers log one event per
// meaningful step (render requested, render finished) so a container log
// collector can compute the same metrics without the health endpoint.

const SENSITIVE_KEY = /(key|token|secret|password|apikey|username|user)/i;

function clean(value) {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return undefined;
}

// Drops credential-shaped fields and anything that is not a scalar, so a log
// line can never carry an API key or a listening history.
export function sanitizeFields(fields = {}) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (key === 'username' || key === 'credentials') continue;
    const cleaned = clean(value);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  return out;
}

export function formatLogLine(level, event, fields = {}, now = Date.now()) {
  return JSON.stringify({
    ts: new Date(now).toISOString(),
    level,
    event,
    ...sanitizeFields(fields),
  });
}

export function logEvent(level, event, fields = {}, options = {}) {
  const line = formatLogLine(level, event, fields, options.now ?? Date.now());
  const write = options.write || ((text) => process.stdout.write(`${text}\n`));
  try {
    write(line);
  } catch {
    // Logging must never fail a request.
  }
}
