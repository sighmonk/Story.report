import path from 'path';
import dotenv from 'dotenv';

export const dynamic = 'force-dynamic';

// Load the repo-root .env so the server-side fallback credentials match
// what the generator (index.js) uses. Next.js only loads web/.env* by itself.
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });

const API_BASE_URL = 'https://ws.audioscrobbler.com/2.0';

/**
 * Validates Last.fm credentials coming from the web form.
 *
 * POST body: { username?, apiKey? }
 * If a value is omitted, the server-side .env value is used instead
 * (so the user can check whatever is currently configured).
 *
 * Returns: { ok: true, user: { username, realname, playcount, country } }
 *       or: { ok: false, error: '...' }
 */
export async function POST(request) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const { username, apiKey } = body;
  const user = (username || process.env.LASTFM_USERNAME || '').trim();
  const key = (apiKey || process.env.LASTFM_API_KEY || '').trim();

  if (!user || !key) {
    return Response.json(
      { ok: false, error: 'Both username and API key are required.' },
      { status: 400 }
    );
  }

  const url =
    `${API_BASE_URL}/?method=user.getInfo` +
    `&user=${encodeURIComponent(user)}` +
    `&api_key=${encodeURIComponent(key)}` +
    `&format=json`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    let response;
    try {
      response = await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }

    const data = await response.json().catch(() => ({}));

    // Last.fm returns HTTP 200 with an `error` field on failure.
    if (data && data.error) {
      return Response.json({
        ok: false,
        error: `${data.message || 'Last.fm API error'} (code ${data.error})`,
      });
    }

    const info = (data && data.user) || {};
    return Response.json({
      ok: true,
      user: {
        username: info.name || user,
        realname: info.realname || '',
        playcount: parseInt(info.playcount, 10) || 0,
        country: info.country || '',
      },
    });
  } catch (error) {
    const aborted = error.name === 'AbortError';
    return Response.json({
      ok: false,
      error: aborted
        ? 'Last.fm API request timed out.'
        : error.message || 'Could not reach Last.fm API.',
    });
  }
}
