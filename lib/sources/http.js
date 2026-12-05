import axios from 'axios';

// MusicBrainz rejects requests without a descriptive User-Agent, and the other
// providers appreciate one, so every outbound request sends the same value.
export const USER_AGENT = 'Story.report/1.0 (+https://github.com/sighmonk/Story.report)';

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

export class HttpError extends Error {
  constructor(message, { status = 0, url = '', body = null } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') {
    return headers.get(name) ?? undefined;
  }
  return headers[name] ?? headers[name.toLowerCase()];
}

// Providers publish either a Retry-After delay or a rate-limit reset window.
// Fall back to exponential backoff when neither is present.
function retryDelayMs(headers, attempt) {
  const retryAfter = headerValue(headers, 'retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds, 0) * 1000, 10_000);
    const timestamp = Date.parse(retryAfter);
    if (!Number.isNaN(timestamp)) return Math.min(Math.max(timestamp - Date.now(), 0), 10_000);
  }

  const resetIn = Number(headerValue(headers, 'x-ratelimit-reset-in'));
  if (Number.isFinite(resetIn) && resetIn > 0) return Math.min(resetIn * 1000, 10_000);

  return Math.min(300 * 2 ** attempt, 5000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The same failure shape as a network error, marked as a caller abort. */
function abortedError(label, url) {
  const error = new HttpError(`${label} aborted`, { url });
  error.code = 'aborted';
  return error;
}

/**
 * HTTP with retries for transient failures.
 *
 * Resolves for 2xx responses and throws `HttpError` otherwise, so callers can
 * branch on `error.status` (for example 404 for an unknown user).
 */
async function httpRequest(method, url, {
  params,
  headers,
  data,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  responseType = 'json',
  auth,
  maxAttempts = MAX_ATTEMPTS,
  label = 'request',
  signal,
} = {}) {
  let lastNetworkError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (signal?.aborted) throw abortedError(label, url);

    let response;
    try {
      response = await axios({
        method,
        url,
        params,
        data,
        headers: { 'User-Agent': USER_AGENT, ...headers },
        timeout: timeoutMs,
        responseType,
        auth,
        signal,
        validateStatus: () => true,
      });
    } catch (error) {
      // A caller that gave up must not keep retrying a slow provider.
      if (signal?.aborted) throw abortedError(label, url);
      lastNetworkError = error;
      if (attempt < maxAttempts - 1) {
        await sleep(retryDelayMs(null, attempt));
        continue;
      }
      break;
    }

    const { status } = response;
    if (status >= 200 && status < 300) return response;

    if (RETRYABLE_STATUSES.has(status) && attempt < maxAttempts - 1) {
      await sleep(retryDelayMs(response.headers, attempt));
      continue;
    }

    throw new HttpError(`${label} failed with HTTP ${status}`, {
      status,
      url,
      body: response.data,
    });
  }

  throw new HttpError(`${label} failed: ${lastNetworkError?.message || 'network error'}`, { url });
}

export async function httpGet(url, options = {}) {
  return httpRequest('get', url, options);
}

/** POST for read-only providers that take a JSON body (ListenBrainz Labs). */
export async function httpPost(url, options = {}) {
  return httpRequest('post', url, options);
}

export async function getJson(url, options = {}) {
  const response = await httpGet(url, options);
  return { status: response.status, data: response.data, headers: response.headers };
}

export async function postJson(url, options = {}) {
  const response = await httpPost(url, options);
  return { status: response.status, data: response.data, headers: response.headers };
}

export async function getBuffer(url, options = {}) {
  const response = await httpGet(url, { ...options, responseType: 'arraybuffer' });
  return Buffer.from(response.data);
}
