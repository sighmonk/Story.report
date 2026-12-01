export const dynamic = 'force-dynamic';

const LISTENBRAINZ_API_BASE_URL = 'https://api.listenbrainz.org';
const LASTFM_API_BASE_URL = 'https://ws.audioscrobbler.com/2.0';

const LASTFM_PRO_REQUIRED =
  'A Last.fm API key now requires a Last.fm Pro subscription. ' +
  'Switch the data source to ListenBrainz to generate a report without a key.';

function normalizeSource(value) {
  const source = String(value || '').trim().toLowerCase();
  return source === 'lastfm' ? 'lastfm' : 'listenbrainz';
}

async function fetchJson(url, label) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  } catch (error) {
    const aborted = error.name === 'AbortError';
    throw new Error(aborted ? `${label} request timed out.` : `${label} could not be reached.`);
  } finally {
    clearTimeout(timeout);
  }
}

async function validateListenbrainz(username) {
  const encoded = encodeURIComponent(username);
  const [listens, count] = await Promise.all([
    fetchJson(`${LISTENBRAINZ_API_BASE_URL}/1/user/${encoded}/listens?count=1`, 'ListenBrainz'),
    fetchJson(`${LISTENBRAINZ_API_BASE_URL}/1/user/${encoded}/listen-count`, 'ListenBrainz'),
  ]);

  if (listens.response.status === 404) {
    return { ok: false, error: `No ListenBrainz user named "${username}". Check the spelling.` };
  }
  if (listens.response.status === 429) {
    return { ok: false, error: 'ListenBrainz is rate limiting this server. Try again in a few seconds.' };
  }
  if (!listens.response.ok) {
    return { ok: false, error: `ListenBrainz answered HTTP ${listens.response.status}.` };
  }

  const totalListens = count.response.ok
    ? Number(count.data?.payload?.count) || 0
    : Number(listens.data?.payload?.count) || 0;

  return {
    ok: true,
    source: 'listenbrainz',
    user: { username, totalListens },
  };
}

async function validateLastfm(username, apiKey) {
  const url =
    `${LASTFM_API_BASE_URL}/?method=user.getInfo` +
    `&user=${encodeURIComponent(username)}` +
    `&api_key=${encodeURIComponent(apiKey)}` +
    `&format=json`;

  let result;
  try {
    result = await fetchJson(url, 'Last.fm');
  } catch (error) {
    return { ok: false, error: error.message };
  }

  const { response, data } = result;

  // Since 1 December 2026 blocked reads answer HTTP 403 with the usual JSON error.
  if (data && data.error) {
    const code = Number(data.error);
    if (code === 33 || code === 10 || code === 26) {
      return { ok: false, error: `${data.message} (code ${code}). ${LASTFM_PRO_REQUIRED}` };
    }
    if (code === 6) {
      return { ok: false, error: `No Last.fm user named "${username}".` };
    }
    return { ok: false, error: `${data.message || 'Last.fm API error'} (code ${code})` };
  }

  if (!response.ok) {
    return { ok: false, error: `Last.fm answered HTTP ${response.status}.` };
  }

  const info = data.user || {};
  const playcount = parseInt(info.playcount, 10) || 0;
  return {
    ok: true,
    source: 'lastfm',
    user: {
      username: info.name || username,
      totalListens: playcount,
      realname: info.realname || '',
      country: info.country || '',
    },
  };
}

/**
 * Validates the credentials of the selected data source.
 *
 * POST body: { source: 'listenbrainz' | 'lastfm', username, apiKey? }
 *
 * The server deliberately has no fallback to its own .env credentials: this
 * endpoint is public, so validating the owner's account would leak its name.
 */
export async function POST(request) {
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }

  const source = normalizeSource(body.source);
  const username = (body.username || '').trim();
  const apiKey = (body.apiKey || '').trim();

  if (!username) {
    return Response.json({ ok: false, error: 'A username is required.' }, { status: 400 });
  }
  if (source === 'lastfm' && !apiKey) {
    return Response.json(
      { ok: false, error: 'A Last.fm API key is required (it needs Last.fm Pro).' },
      { status: 400 }
    );
  }

  try {
    const result =
      source === 'lastfm'
        ? await validateLastfm(username, apiKey)
        : await validateListenbrainz(username);
    return Response.json(result);
  } catch (error) {
    return Response.json({ ok: false, error: error.message || 'Could not reach the data source.' });
  }
}
