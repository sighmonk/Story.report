// In-memory token bucket for the public API routes. A reverse proxy in front of
// the app (Cloudflare) is the first line of defence; this limiter protects the
// Node process when the app is reached directly as well.
//
// Buckets are keyed by route name + client key, so filling the font-download
// bucket cannot block renders. Everything is process-local: restarting the
// process (or running several instances) resets the counters, which is fine for
// the single-container deployment this app targets.

const DEFAULT_WINDOW_MS = 60_000;

function positiveNumber(value, fallback) {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

// Per-route limits come from RATE_LIMIT_<NAME>_MAX with RATE_LIMIT_MAX as the
// shared fallback; the window is shared through RATE_LIMIT_WINDOW_MS.
export function rateLimitConfig(env, name, defaultMax) {
  const upper = String(name || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  const shared = positiveNumber(env?.RATE_LIMIT_MAX, undefined);
  const specific = positiveNumber(env?.[`RATE_LIMIT_${upper}_MAX`], undefined);
  return {
    max: Math.max(1, Math.floor(specific ?? shared ?? defaultMax)),
    windowMs: positiveNumber(env?.RATE_LIMIT_WINDOW_MS, DEFAULT_WINDOW_MS),
  };
}

// x-forwarded-for is a comma separated list; the first entry is the client as
// seen by the proxy. Without any header the request is limited as "unknown".
export function clientKey(headers) {
  const forwarded = headers?.get?.('x-forwarded-for');
  if (forwarded) {
    const first = String(forwarded).split(',')[0].trim();
    if (first) return first;
  }
  const realIp = headers?.get?.('x-real-ip');
  if (realIp) {
    const value = String(realIp).trim();
    if (value) return value;
  }
  return 'unknown';
}

export class TokenBucketLimiter {
  constructor({ max, windowMs, now = Date.now } = {}) {
    this.max = Math.max(1, Math.floor(max ?? 1));
    this.windowMs = Math.max(1, windowMs ?? DEFAULT_WINDOW_MS);
    this.now = now;
    this.buckets = new Map();
    this.lastSweepAt = now();
  }

  // Refilled at max tokens per window, so a full bucket allows a burst of
  // `max` calls and then one call per windowMs / max.
  refillRatePerMs() {
    return this.max / this.windowMs;
  }

  take(key) {
    const now = this.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: this.max, updatedAt: now };
      this.buckets.set(key, bucket);
    } else {
      const elapsed = Math.max(0, now - bucket.updatedAt);
      bucket.tokens = Math.min(this.max, bucket.tokens + elapsed * this.refillRatePerMs());
      bucket.updatedAt = now;
    }

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { ok: true, remaining: Math.floor(bucket.tokens), retryAfterSeconds: 0 };
    }

    const missing = 1 - bucket.tokens;
    const retryAfterSeconds = Math.max(1, Math.ceil(missing / this.refillRatePerMs() / 1000));
    return { ok: false, remaining: 0, retryAfterSeconds };
  }

  // Buckets for clients that stopped calling would leak memory, so idle ones are
  // dropped once they hold a full bucket again.
  sweep() {
    const now = this.now();
    if (now - this.lastSweepAt < this.windowMs) return 0;
    this.lastSweepAt = now;
    let removed = 0;
    for (const [key, bucket] of this.buckets) {
      const elapsed = Math.max(0, now - bucket.updatedAt);
      if (bucket.tokens + elapsed * this.refillRatePerMs() >= this.max) {
        this.buckets.delete(key);
        removed += 1;
      }
    }
    return removed;
  }
}

// One limiter per route so their budgets stay independent.
const limiters = new Map();

export function getLimiter(name, env = process.env, defaultMax = 30) {
  const config = rateLimitConfig(env, name, defaultMax);
  const signature = `${config.max}:${config.windowMs}`;
  const existing = limiters.get(name);
  if (existing && existing.signature === signature) return existing.limiter;

  const limiter = new TokenBucketLimiter(config);
  limiters.set(name, { signature, limiter });
  return limiter;
}

// Test hook: forget every limiter (module state would otherwise leak between
// test cases).
export function resetLimiters() {
  limiters.clear();
}

/**
 * Applies the route's limit to the caller.
 *
 * @returns {{ok: true, remaining: number} | {ok: false, remaining: 0, retryAfterSeconds: number}}
 */
export function checkRateLimit({ name, headers, env = process.env, defaultMax = 30 }) {
  const limiter = getLimiter(name, env, defaultMax);
  limiter.sweep();
  return limiter.take(clientKey(headers));
}

export const RATE_LIMIT_DEFAULTS = {
  generate: 30,
  validate: 60,
  stats: 10,
  'stats-export': 60,
  fonts: 10,
  'font-refresh': 3,
  'font-download': 3,
};
