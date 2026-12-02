/**
 * Reads a fetch response as JSON without ever throwing a parser error.
 *
 * Next.js answers an uncaught route error (and most proxies a gateway failure)
 * with an HTML page, so `resp.json()` throws a `SyntaxError` whose message
 * ("Unexpected token '<'") ended up in the render panel while the real server
 * error stayed hidden. `readJsonResponse` reads the body once and turns a
 * non-JSON answer into a readable, status-aware message.
 */

function nonJsonMessage(status) {
  if (status >= 500) {
    return `The server could not complete the request (HTTP ${status}). Check the server status.`;
  }
  return `The server returned an unexpected response (HTTP ${status}). Check the server status.`;
}

/**
 * @param {Response} resp
 * @returns {Promise<{ ok: true, data: any } | { ok: false, status: number, error: string }>}
 */
export async function readJsonResponse(resp) {
  const status = Number(resp?.status) || 0;

  let text;
  try {
    text = await resp.text();
  } catch {
    return {
      ok: false,
      status,
      error: `The connection to the server dropped before it answered (HTTP ${status}).`,
    };
  }

  if (!text.trim()) {
    return {
      ok: false,
      status,
      error: nonJsonMessage(status),
    };
  }

  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status, error: nonJsonMessage(status) };
  }
}
