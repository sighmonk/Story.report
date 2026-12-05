import { readJsonBody, validateAccountInput } from '../../../lib/limits';
import { checkRateLimit, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { jsonRoute } from '../../../lib/route-error';
import { getRunId } from '../../../lib/runs';
import { isImportSource, normalizeSource } from '../../../lib/sources';
import { storage } from '../../../lib/storage';

export const dynamic = 'force-dynamic';

const LISTENBRAINZ_API_BASE_URL = 'https://api.listenbrainz.org';
const LASTFM_API_BASE_URL = 'https://ws.audioscrobbler.com/2.0';
const LIBREFM_API_BASE_URL = 'https://libre.fm/2.0';
const USER_AGENT = 'Story.report/1.0 (+https://github.com/sighmonk/Story.report)';

const LASTFM_PRO_REQUIRED =
  'A Last.fm API key now requires a Last.fm Pro subscription. ' +
  'Switch the data source to ListenBrainz to generate a report without a key.';

async function fetchJson(url, label) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT },
    });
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
 * Libre.fm mirrors the AudioScrobbler API and needs no key: `user.getInfo` is
 * enough to prove the account exists. Only a username, so the same JSON error
 * shape the Last.fm branch handles applies here without the Pro caveat.
 */
async function validateLibrefm(username) {
  const url =
    `${LIBREFM_API_BASE_URL}/?method=user.getInfo` +
    `&user=${encodeURIComponent(username)}` +
    `&format=json`;

  let result;
  try {
    result = await fetchJson(url, 'Libre.fm');
  } catch (error) {
    return { ok: false, error: error.message };
  }

  const { response, data } = result;
  if (data && data.error) {
    const code = Number(data.error);
    if (code === 6) {
      return { ok: false, error: `No Libre.fm user named "${username}".` };
    }
    return { ok: false, error: `${data.message || 'Libre.fm API error'} (code ${code})` };
  }
  if (!response.ok) {
    return { ok: false, error: `Libre.fm answered HTTP ${response.status}.` };
  }

  const info = data.user || {};
  return {
    ok: true,
    source: 'librefm',
    user: {
      username: info.name || username,
      totalListens: parseInt(info.playcount, 10) || 0,
    },
  };
}

/**
 * Validates the credentials of the selected data source.
 *
 * POST body: { source: 'listenbrainz' | 'librefm' | 'lastfm' | 'spotify-import',
 *              username, apiKey? }
 *
 * The server deliberately has no fallback to its own .env credentials: this
 * endpoint is public, so validating the owner's account would leak its name.
 */
async function POSTHandler(request) {
  const limit = checkRateLimit({
    name: 'validate',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS.validate,
  });
  if (!limit.ok) {
    return Response.json(
      {
        ok: false,
        error: `Too many checks. Please try again in ${limit.retryAfterSeconds}s.`,
      },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return Response.json({ ok: false, error: parsed.error }, { status: parsed.status });
  }

  const source = normalizeSource(parsed.body.source);
  const importSource = isImportSource(source);
  const account = validateAccountInput(
    importSource ? { ...parsed.body, username: parsed.body.username || 'Spotify export' } : parsed.body,
    { requireApiKey: source === 'lastfm' }
  );
  if (!account.ok) {
    return Response.json({ ok: false, error: account.error }, { status: account.status });
  }

  const { username, apiKey } = account.body;

  if (importSource) {
    const runId = getRunId(request);
    const payload = runId ? storage.readImportedListens(runId) : null;
    if (!payload) {
      return Response.json({
        ok: false,
        error: 'Import your Spotify export first: the page reads the file uploaded in this browser.',
      });
    }
    return Response.json({
      ok: true,
      source: 'spotify-import',
      user: { username: payload.label, totalListens: payload.count },
    });
  }

  try {
    const result =
      source === 'lastfm'
        ? await validateLastfm(username, apiKey)
        : source === 'librefm'
          ? await validateLibrefm(username)
          : await validateListenbrainz(username);
    return Response.json(result);
  } catch (error) {
    return Response.json({ ok: false, error: error.message || 'Could not reach the data source.' });
  }
}

export const POST = jsonRoute(POSTHandler, 'validate');
