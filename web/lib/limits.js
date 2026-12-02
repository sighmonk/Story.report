// Input limits for the public JSON endpoints. Every rule here exists because the
// value ends up in a child process environment or in the Typst source, and the
// endpoint is reachable by anyone.

const DEFAULT_MAX_JSON_BYTES = 8 * 1024;

export const FIELD_LIMITS = {
  username: 64,
  apiKey: 128,
  displayName: 40,
  footer: 120,
  font: 80,
  date: 10,
  mosaicArtistCount: { min: 2, max: 10 },
  wordCloudTagCount: { min: 1, max: 50 },
};

export const TEXT_COLOR_MODES = ['auto', 'light', 'dark'];

export function maxJsonBytes(env = process.env) {
  const parsed = Number.parseInt(env?.MAX_JSON_BYTES ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_JSON_BYTES;
}

export function formatBytes(bytes) {
  if (bytes >= 1024 && bytes % 1024 === 0) return `${bytes / 1024} KB`;
  return `${bytes} bytes`;
}

function error(message) {
  return { ok: false, error: message, status: 400 };
}

/**
 * Reads a JSON body, refusing anything above `maxBytes`.
 *
 * The declared Content-Length is checked first, but the stream is measured as
 * well: a chunked request without that header must not be able to exhaust the
 * process memory.
 */
export async function readJsonBody(request, { maxBytes = maxJsonBytes() } = {}) {
  const declared = Number(request?.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return error(`The request body is larger than ${formatBytes(maxBytes)}.`);
  }

  let text = '';
  const body = request?.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > maxBytes) {
          await reader.cancel().catch(() => {});
          return error(`The request body is larger than ${formatBytes(maxBytes)}.`);
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } catch {
      return error('The request body could not be read.');
    }
  } else if (typeof request?.text === 'function') {
    text = await request.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      return error(`The request body is larger than ${formatBytes(maxBytes)}.`);
    }
  }

  if (!text.trim()) return { ok: true, body: {} };

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return error('The request body is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return error('The request body must be a JSON object.');
  }
  return { ok: true, body: parsed };
}

// Optional string field: trimmed, length-bounded, control characters rejected.
function checkText(value, name, maxLength, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    return required ? error(`${name} is required.`) : { ok: true, value: '' };
  }
  if (typeof value !== 'string') return error(`${name} must be a string.`);
  const trimmed = value.trim();
  if (required && !trimmed) return error(`${name} is required.`);
  if (trimmed.length > maxLength) {
    return error(`${name} must be at most ${maxLength} characters.`);
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return error(`${name} must not contain control characters.`);
  }
  return { ok: true, value: trimmed };
}

// Optional integer field inside a closed range; an omitted value stays unset.
function checkCount(value, name, { min, max }) {
  if (value === undefined || value === null || value === '') return { ok: true, value: undefined };
  const count = Number(value);
  if (!Number.isInteger(count) || count < min || count > max) {
    return error(`${name} must be a whole number between ${min} and ${max}.`);
  }
  return { ok: true, value: count };
}

function checkHex(value, name) {
  if (value === undefined || value === null || value === '') return { ok: true, value: '' };
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    return error(`${name} must be a #rrggbb hex colour.`);
  }
  return { ok: true, value: value.toLowerCase() };
}

function checkDate(value, name) {
  if (value === undefined || value === null || value === '') return { ok: true, value: '' };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return error(`${name} must be a YYYY-MM-DD date.`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    return error(`${name} is not a real calendar date.`);
  }
  return { ok: true, value };
}

/**
 * Validates the fields both /api/generate and /api/validate accept.
 * Returns `{ok: true, body}` with normalised strings, or `{ok, error, status}`.
 */
export function validateAccountInput(body, { requireApiKey = false } = {}) {
  const username = checkText(body.username, 'username', FIELD_LIMITS.username, { required: true });
  if (!username.ok) return username;

  const apiKey = checkText(body.apiKey, 'apiKey', FIELD_LIMITS.apiKey);
  if (!apiKey.ok) return apiKey;

  if (requireApiKey && !apiKey.value) {
    return error('A Last.fm API key is required (it needs Last.fm Pro).');
  }

  return {
    ok: true,
    body: { username: username.value, apiKey: apiKey.value },
  };
}

/**
 * Validates the optional presentation fields of /api/generate. Values that are
 * not sent stay empty so the generator keeps its defaults.
 */
export function validateReportInput(body) {
  const checks = [
    ['displayName', FIELD_LIMITS.displayName],
    ['footer', FIELD_LIMITS.footer],
    ['font', FIELD_LIMITS.font],
    ['fontSecondary', FIELD_LIMITS.font],
  ];
  const out = {};
  for (const [name, limit] of checks) {
    const result = checkText(body[name], name, limit);
    if (!result.ok) return result;
    out[name] = result.value;
  }

  for (const name of ['bg', 'accent']) {
    const result = checkHex(body[name], name);
    if (!result.ok) return result;
    out[name] = result.value;
  }

  const from = checkDate(body.from, 'from');
  if (!from.ok) return from;
  const to = checkDate(body.to, 'to');
  if (!to.ok) return to;
  if (from.value && to.value && from.value > to.value) {
    return error('The start date must not be after the end date.');
  }
  out.from = from.value;
  out.to = to.value;

  for (const name of ['mosaicArtistCount', 'wordCloudTagCount']) {
    const result = checkCount(body[name], name, FIELD_LIMITS[name]);
    if (!result.ok) return result;
    if (result.value !== undefined) out[name] = result.value;
  }

  if (body.textColorMode !== undefined && body.textColorMode !== null && body.textColorMode !== '') {
    if (!TEXT_COLOR_MODES.includes(body.textColorMode)) {
      return error(`textColorMode must be one of: ${TEXT_COLOR_MODES.join(', ')}.`);
    }
    out.textColorMode = body.textColorMode;
  }

  return { ok: true, body: out };
}
