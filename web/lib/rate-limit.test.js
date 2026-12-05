import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  clientKey,
  getLimiter,
  RATE_LIMIT_DEFAULTS,
  rateLimitConfig,
  resetLimiters,
  TokenBucketLimiter,
} from './rate-limit.js';

function headers(map) {
  return {
    get(name) {
      return map[name.toLowerCase()] ?? null;
    },
  };
}

describe('rateLimitConfig', () => {
  it('uses the route default and a one minute window', () => {
    assert.deepEqual(rateLimitConfig({}, 'generate', 30), { max: 30, windowMs: 60_000 });
  });

  it('prefers the route override, then the shared limit', () => {
    assert.equal(rateLimitConfig({ RATE_LIMIT_MAX: '12' }, 'generate', 30).max, 12);
    assert.equal(
      rateLimitConfig({ RATE_LIMIT_MAX: '12', RATE_LIMIT_GENERATE_MAX: '5' }, 'generate', 30).max,
      5
    );
    assert.equal(
      rateLimitConfig({ RATE_LIMIT_FONT_REFRESH_MAX: '2' }, 'font-refresh', 3).max,
      2
    );
    assert.equal(
      rateLimitConfig({ RATE_LIMIT_WINDOW_MS: '5000' }, 'fonts', 10).windowMs,
      5000
    );
  });

  it('ignores unusable values', () => {
    assert.equal(rateLimitConfig({ RATE_LIMIT_MAX: 'nope' }, 'generate', 30).max, 30);
    assert.equal(rateLimitConfig({ RATE_LIMIT_MAX: '-4' }, 'generate', 30).max, 30);
  });
});

describe('clientKey', () => {
  it('prefers the address our edge wrote', () => {
    assert.equal(
      clientKey(headers({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '10.0.0.1' })),
      '203.0.113.7'
    );
  });

  it('uses the rightmost forwarded hop, never the caller-supplied one', () => {
    assert.equal(clientKey(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })), '10.0.0.1');
    // Rotating the prefix must not mint a new bucket, which is how the limiter
    // used to be bypassed.
    assert.equal(clientKey(headers({ 'x-forwarded-for': '198.51.100.9, 10.0.0.1' })), '10.0.0.1');
  });

  it('falls back to x-real-ip and then to a shared key', () => {
    assert.equal(clientKey(headers({ 'x-real-ip': '198.51.100.4' })), '198.51.100.4');
    assert.equal(clientKey(headers({})), 'unknown');
    assert.equal(clientKey(undefined), 'unknown');
  });

  it('skips values that cannot be an address', () => {
    assert.equal(clientKey(headers({ 'cf-connecting-ip': 'not an ip' })), 'unknown');
    assert.equal(clientKey(headers({ 'cf-connecting-ip': 'x'.repeat(64) })), 'unknown');
    assert.equal(clientKey(headers({ 'x-forwarded-for': '203.0.113.7, <script>' })), '203.0.113.7');
  });
});

describe('TokenBucketLimiter', () => {
  it('allows a burst and then rejects until the bucket refills', () => {
    let now = 1_000;
    const limiter = new TokenBucketLimiter({ max: 3, windowMs: 60_000, now: () => now });

    assert.equal(limiter.take('ip').ok, true);
    assert.equal(limiter.take('ip').ok, true);
    const last = limiter.take('ip');
    assert.equal(last.ok, true);
    assert.equal(last.remaining, 0);

    const blocked = limiter.take('ip');
    assert.equal(blocked.ok, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    // One token refills every windowMs / max = 20 s.
    now += 20_001;
    assert.equal(limiter.take('ip').ok, true);
  });

  it('keeps buckets per key', () => {
    const limiter = new TokenBucketLimiter({ max: 1, windowMs: 60_000, now: () => 0 });
    assert.equal(limiter.take('a').ok, true);
    assert.equal(limiter.take('b').ok, true);
    assert.equal(limiter.take('a').ok, false);
  });

  it('drops idle buckets that have refilled', () => {
    let now = 0;
    const limiter = new TokenBucketLimiter({ max: 2, windowMs: 1_000, now: () => now });
    limiter.take('a');
    limiter.take('a');
    assert.equal(limiter.buckets.size, 1);

    now += 2_000;
    assert.equal(limiter.sweep(), 1);
    assert.equal(limiter.buckets.size, 0);
  });

  it('caps how many keys it remembers', () => {
    const limiter = new TokenBucketLimiter({ max: 1, windowMs: 60_000, maxBuckets: 2, now: () => 0 });
    limiter.take('a');
    limiter.take('b');
    limiter.take('c');

    assert.equal(limiter.buckets.size, 2);
    assert.equal(limiter.buckets.has('a'), false);
    assert.equal(limiter.buckets.has('c'), true);
  });
});

describe('getLimiter', () => {
  it('reuses a limiter while its configuration is unchanged', () => {
    resetLimiters();
    const env = { RATE_LIMIT_GENERATE_MAX: '2' };
    const first = getLimiter('generate', env, RATE_LIMIT_DEFAULTS.generate);
    assert.equal(getLimiter('generate', env, RATE_LIMIT_DEFAULTS.generate), first);

    const changed = getLimiter('generate', { RATE_LIMIT_GENERATE_MAX: '9' }, 30);
    assert.notEqual(changed, first);
    resetLimiters();
  });
});
