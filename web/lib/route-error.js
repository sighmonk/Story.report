import { logEvent } from './log.js';

/**
 * Wraps a route handler so an unexpected exception becomes a JSON answer.
 *
 * Next.js renders an uncaught error as an HTML error page, which the browser
 * client cannot parse; the UI then shows a JSON parse error instead of the
 * server failure. Every JSON API route returns `{ ok: false, error }` with
 * HTTP 500 here, and the exception is logged without request credentials.
 */
export function jsonRoute(handler, label = 'route') {
  return async function wrapped(request, context) {
    try {
      return await handler(request, context);
    } catch (error) {
      logEvent('error', 'route.failed', {
        route: label,
        message: String(error?.message || error),
      });
      return Response.json(
        { ok: false, error: 'The server could not complete the request.' },
        { status: 500 }
      );
    }
  };
}
