/**
 * Interprets the JSON body of `POST /api/generate`.
 *
 * The render queue answers `{ ok: true, superseded: true }` when a newer request
 * for the same run replaced a *pending* job. Nothing has been rendered for that
 * request, so treating it as success points the preview at a missing PNG — which
 * is exactly the "Check & Generate produces no render" bug. It is a separate
 * state: another render is in flight and the client must wait for it.
 */

/** @returns {{ state: 'done' } | { state: 'inflight' } | { state: 'error', error: string }} */
export function interpretGenerateResponse(data) {
  if (!data || data.ok !== true) {
    return {
      state: 'error',
      error: (data && data.error) || 'The server did not return a report.',
    };
  }
  if (data.superseded === true) return { state: 'inflight' };
  return { state: 'done' };
}
