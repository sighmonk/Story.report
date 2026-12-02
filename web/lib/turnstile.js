// Optional Cloudflare Turnstile on the generate form.
//
// The widget is opt-in: without TURNSTILE_SECRET_KEY the server skips the check
// and the client does not render the widget, so local development and
// single-user deployments behave exactly as before. Set both the site key
// (NEXT_PUBLIC_TURNSTILE_SITE_KEY, inlined at build time) and the secret to
// require a token from anonymous visitors.

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const DEFAULT_TIMEOUT_MS = 10_000;

export function turnstileConfig(env = process.env) {
  const secretKey = String(env.TURNSTILE_SECRET_KEY || '').trim();
  return {
    secretKey,
    required: secretKey.length > 0,
    siteKey: String(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim(),
  };
}

/**
 * Verifies a Turnstile token. Returns `{ok: true, skipped: true}` when the
 * instance has no secret configured.
 *
 * @param {{token?: string, remoteIp?: string, env?: object, fetchImpl?: Function}} options
 */
export async function verifyTurnstile({ token, remoteIp, env = process.env, fetchImpl = fetch } = {}) {
  const config = turnstileConfig(env);
  if (!config.required) return { ok: true, skipped: true };
  if (!token) return { ok: false, error: 'Complete the human verification to continue.' };

  const body = new URLSearchParams({ secret: config.secretKey, response: String(token) });
  if (remoteIp) body.set('remoteip', String(remoteIp));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetchImpl(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (data && data.success) return { ok: true };
    const codes = Array.isArray(data?.['error-codes']) ? data['error-codes'] : [];
    return {
      ok: false,
      error: `Human verification failed${codes.length ? ` (${codes.join(', ')})` : ''}. Please try again.`,
    };
  } catch (error) {
    const aborted = error && error.name === 'AbortError';
    return {
      ok: false,
      error: aborted
        ? 'Human verification timed out. Please try again.'
        : 'Human verification could not be reached. Please try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}
