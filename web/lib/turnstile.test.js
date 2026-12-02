import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { turnstileConfig, verifyTurnstile } from './turnstile.js';

function jsonFetch(payload) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url, options });
    return { json: async () => payload };
  };
  impl.calls = calls;
  return impl;
}

describe('turnstileConfig', () => {
  it('is disabled without a secret', () => {
    assert.equal(turnstileConfig({}).required, false);
    assert.equal(turnstileConfig({ NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'site' }).required, false);
  });

  it('is required as soon as the secret is set', () => {
    const config = turnstileConfig({
      TURNSTILE_SECRET_KEY: 'secret',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'site',
    });
    assert.deepEqual(config, { secretKey: 'secret', required: true, siteKey: 'site' });
  });
});

describe('verifyTurnstile', () => {
  it('skips the check when not configured', async () => {
    const result = await verifyTurnstile({ token: '', env: {} });
    assert.deepEqual(result, { ok: true, skipped: true });
  });

  it('rejects a missing token when configured', async () => {
    const result = await verifyTurnstile({ env: { TURNSTILE_SECRET_KEY: 'secret' } });
    assert.equal(result.ok, false);
    assert.match(result.error, /human verification/i);
  });

  it('posts the secret, token and IP and accepts success', async () => {
    const fetchImpl = jsonFetch({ success: true });
    const result = await verifyTurnstile({
      token: 'tok',
      remoteIp: '203.0.113.7',
      env: { TURNSTILE_SECRET_KEY: 'secret' },
      fetchImpl,
    });

    assert.deepEqual(result, { ok: true });
    const [{ options }] = fetchImpl.calls;
    assert.equal(options.body.get('secret'), 'secret');
    assert.equal(options.body.get('response'), 'tok');
    assert.equal(options.body.get('remoteip'), '203.0.113.7');
  });

  it('reports the verification error codes', async () => {
    const fetchImpl = jsonFetch({ success: false, 'error-codes': ['invalid-input-response'] });
    const result = await verifyTurnstile({
      token: 'tok',
      env: { TURNSTILE_SECRET_KEY: 'secret' },
      fetchImpl,
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /invalid-input-response/);
  });

  it('degrades to a retryable error when Cloudflare is unreachable', async () => {
    const fetchImpl = async () => {
      throw new Error('network down');
    };
    const result = await verifyTurnstile({
      token: 'tok',
      env: { TURNSTILE_SECRET_KEY: 'secret' },
      fetchImpl,
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /could not be reached/i);
  });
});
