import path from 'path';
import { NextResponse } from 'next/server';

import { aggregateListeningData } from '../../../../lib/aggregate.js';
import { analyseArtists } from '../../../../lib/artist-similarity.js';
import { buildDiscovery } from '../../../../lib/discovery.js';
import { isGenreTag } from '../../../../lib/sources/genres.js';
import { combineTagWeights } from '../../../../lib/sources/tag-weights.js';
import { buildWrapped } from '../../../../lib/wrapped.js';
import { createSource } from '../../../../lib/sources/index.js';
import { readJsonBody, validateAccountInput } from '../../../lib/limits';
import { logEvent } from '../../../lib/log';
import { checkRateLimit, clientKey, RATE_LIMIT_DEFAULTS } from '../../../lib/rate-limit';
import { jsonRoute } from '../../../lib/route-error';
import {
  RUN_COOKIE,
  getRunId,
  newRunId,
  repoRoot,
  runCookieOptions,
} from '../../../lib/runs';
import {
  buildComparison,
  buildGenreEvolution,
  buildStatsView,
  collectArtists,
  findNewArtists,
  monthlyBuckets,
  yearMonthSeries,
} from '../../../lib/stats';
import {
  readStatsCache,
  statsCacheKey,
  sweepStatsCache,
  writeStatsCache,
} from '../../../lib/stats-cache';
import {
  STATS_MAX_LISTENS,
  describeStatsError,
  normalizeStatsSource,
  previousRange,
  statsRangeLabel,
  statsTimeBudgetMs,
  validateStatsRange,
} from '../../../lib/stats-fetch';
import { storage } from '../../../lib/storage';
import { verifyTurnstile } from '../../../lib/turnstile';

export const dynamic = 'force-dynamic';

function toSeconds(date) {
  return Math.floor(new Date(`${date}T00:00:00`).getTime() / 1000);
}

function publicEntry(entry, cached) {
  return {
    ok: true,
    cached,
    from: entry.from,
    to: entry.to,
    generatedAt: entry.generatedAt,
    stats: entry.stats,
    year: entry.year || null,
    comparison: entry.comparison || null,
    genreEvolution: entry.genreEvolution || null,
    newArtists: entry.newArtists || [],
    artistMap: entry.artistMap || null,
    coherence: entry.coherence || null,
    albumTags: entry.albumTags || [],
    trackTags: entry.trackTags || [],
    discovery: entry.discovery || null,
    truncated: entry.truncated === true,
  };
}

function rejected(error, status = 400, extraHeaders = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: extraHeaders });
}

async function readSource({ sourceId, username, apiKey, runId }) {
  return createSource(sourceId, {
    username,
    apiKey,
    cacheDir: path.join(repoRoot(), '.cache'),
    // An imported export is a file in this run, not a network account.
    listensFile: sourceId === 'spotify-import' ? storage.importedListensPath(runId) : undefined,
  });
}

// Release and recording tags need the MusicBrainz id, which the aggregate does
// not keep; the listens of the range carry it.
function withMbids(items, listens, keyField, mbidField) {
  const byKey = new Map();
  for (const listen of listens) {
    const mbid = listen?.[mbidField];
    if (mbid && !byKey.has(listen[keyField])) byKey.set(listen[keyField], mbid);
  }
  return (items || []).map((item) => ({ ...item, mbid: byKey.get(item.key) || null }));
}

function rankEntityTags(entries, { genresOnly = false } = {}) {
  const ranked = combineTagWeights(entries, null, 40);
  return (genresOnly ? ranked.filter((tag) => isGenreTag(tag.name)) : ranked).slice(0, 12);
}

async function fetchRange({
  source,
  sourceId,
  username,
  range,
  kind,
  includeTags = true,
  includeDiscovery = false,
  signal,
}) {
  const listens = await source.getListens({
    from: toSeconds(range.from),
    to: toSeconds(range.to),
    signal,
  });
  const truncated = listens.length >= STATS_MAX_LISTENS;
  const aggregate = aggregateListeningData(listens, {
    topArtistsLimit: 24,
    topAlbumsLimit: 12,
    topTracksLimit: 12,
  });
  const topTags = includeTags && listens.length ? await source.getTopTags(aggregate.topArtists) : [];
  const artistTags =
    includeTags && listens.length && source.getArtistTags
      ? await source.getArtistTags(aggregate.topArtists)
      : [];
  // Album genres and track tags come from the same MusicBrainz pool, bounded
  // and cached by the adapter. They are optional: a source without the methods,
  // a failed lookup or an entity without an MBID only drops that ranking.
  const albumTagEntries =
    includeTags && source.getAlbumTags
      ? await source.getAlbumTags(withMbids(aggregate.topAlbums, listens, 'albumKey', 'albumMbid'))
      : [];
  const trackTagEntries =
    includeTags && source.getTrackTags
      ? await source.getTrackTags(withMbids(aggregate.topTracks, listens, 'trackKey', 'trackMbid'))
      : [];
  const albumTags = rankEntityTags(albumTagEntries, { genresOnly: true });
  const trackTags = rankEntityTags(trackTagEntries);
  // The map and the coherence numbers are derived here, once per fetch, from
  // the per-artist genres and the range's own listens, then cached with the
  // entry. The view model stays I/O-free.
  const analysis =
    includeTags && listens.length
      ? analyseArtists({ artists: aggregate.topArtists, artistTags, listens })
      : { map: null, coherence: null };
  const generatedAt = new Date().toISOString();
  const stats = buildStatsView({
    listens,
    topTags,
    monthRange: {
      from: toSeconds(range.from),
      to: toSeconds(range.to),
      label: statsRangeLabel(range.from, range.to),
    },
    userInfo: { username },
    source: sourceId,
    generatedAt,
  });
  const year =
    kind === 'year' || kind === 'year-to-date'
      ? buildWrapped({
          year: Number(range.from.slice(0, 4)),
          listens,
          aggregate,
          topTags,
          generatedAt,
        })
      : null;
  if (year) {
    const yearNumber = Number(range.from.slice(0, 4));
    year.monthly = yearMonthSeries(yearNumber, monthlyBuckets(listens));
    if (kind === 'year-to-date') {
      // Hide the months that have not happened yet instead of plotting zeros.
      year.monthly = year.monthly.slice(0, Number(range.to.slice(5, 7)));
    }
  }

  // Suggestions are metadata, never plays: they are built for the current range
  // only, every slot fails soft, and a source without the optional methods hides
  // the whole block (Last.fm).
  let discovery = null;
  if (includeDiscovery && listens.length) {
    try {
      discovery = await buildDiscovery({ source, aggregate, listens });
    } catch (error) {
      logEvent('warn', 'stats.discovery_failed', { source: sourceId, status: error?.status || 0 });
    }
  }

  return {
    listens,
    aggregate,
    topTags,
    artistTags,
    albumTags,
    trackTags,
    stats,
    year,
    discovery,
    generatedAt,
    truncated,
    analysis,
  };
}

async function buildStatsEntry({ sourceId, username, apiKey, range, compare = true, runId, signal }) {
  const source = await readSource({ sourceId, username, apiKey, runId });
  const current = await fetchRange({
    source,
    sourceId,
    username,
    range,
    kind: range.kind,
    includeDiscovery: true,
    signal,
  });

  let previous = null;
  if (compare) {
    try {
      const previousRangeValue = previousRange(range);
      previous = await fetchRange({
        source,
        sourceId,
        username,
        range: { ...previousRangeValue, kind: 'previous' },
        kind: 'previous',
        includeTags: false,
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      logEvent('warn', 'stats.compare_failed', { source: sourceId, status: error?.status || 0 });
    }
  }

  const comparison = buildComparison(current.stats, previous?.stats || null, {
    label: previous
      ? statsRangeLabel(previous.stats.range.from, previous.stats.range.to)
      : 'Previous period',
  });
  const genreEvolution = buildGenreEvolution({
    listens: current.listens,
    artistTags: current.artistTags,
    months: current.year?.monthly || current.stats.months,
    limit: 6,
  });
  const newArtists = previous
    ? findNewArtists(collectArtists(current.listens), previous.listens)
    : [];

  return {
    from: range.from,
    to: range.to,
    generatedAt: current.generatedAt,
    stats: current.stats,
    year: current.year,
    comparison,
    genreEvolution,
    newArtists,
    artistMap: current.analysis.map,
    coherence: current.analysis.coherence,
    albumTags: current.albumTags,
    trackTags: current.trackTags,
    discovery: current.discovery,
    truncated: current.truncated,
  };
}

function rateLimited(retryAfterSeconds) {
  return rejected(
    `Too many statistics requests. Please try again in ${retryAfterSeconds}s.`,
    429,
    { 'Retry-After': String(retryAfterSeconds) }
  );
}

function statsTimeoutError() {
  const error = new Error('Statistics time budget exceeded');
  error.code = 'stats_timeout';
  return error;
}

async function handle({ request, input }) {
  const limit = checkRateLimit({
    name: 'stats',
    headers: request.headers,
    defaultMax: RATE_LIMIT_DEFAULTS.stats,
  });
  if (!limit.ok) return rateLimited(limit.retryAfterSeconds);

  const sourceId = normalizeStatsSource(input.source);
  const isImport = sourceId === 'spotify-import';
  const runId = getRunId(request) || newRunId();

  // The import lives in this browser's run directory; there is nothing to fetch
  // and no account to check, only a file to find.
  if (isImport && !storage.importedListensExists(runId)) {
    return rejected(
      'Import your Spotify export first: that source reads the file uploaded in this browser.',
      400
    );
  }

  const account = validateAccountInput(
    isImport ? { ...input, username: input.username || 'Spotify export' } : input,
    { requireApiKey: sourceId === 'lastfm' }
  );
  if (!account.ok) return rejected(account.error, account.status);

  const range = validateStatsRange(input);
  if (!range.ok) return rejected(range.error, range.status);

  const human = await verifyTurnstile({
    token: input.turnstileToken,
    remoteIp: clientKey(request.headers),
  });
  if (!human.ok) return rejected(human.error, 403);

  const user = account.body.username;
  // An import is private to one browser, so only the run-scoped copy is kept:
  // a global cache keyed by a label could serve one visitor's plays to another.
  const cacheable = !isImport;
  const key = cacheable
    ? statsCacheKey({
        source: sourceId,
        username: user,
        from: range.body.from,
        to: range.body.to,
      })
    : '';
  const cacheRoot = storage.statsCacheRoot();
  if (cacheable) sweepStatsCache(cacheRoot);

  storage.ensureRunDir(runId);

  const cachedEntry = cacheable ? readStatsCache(cacheRoot, key) : null;
  if (cachedEntry) {
    storage.writeStats(runId, range.body.from, range.body.to, cachedEntry);
    const response = NextResponse.json(publicEntry(cachedEntry, true));
    if (getRunId(request) !== runId) {
      response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
    }
    return response;
  }

  // A cold range is bounded only by provider latency, so the whole request runs
  // under a wall-clock budget. The deadline also aborts the listen pagination;
  // the client's own cancellation aborts it the same way.
  const budgetMs = statsTimeBudgetMs();
  const controller = new AbortController();
  const clientGone = request.signal;
  const abortOnClientGone = () => controller.abort();
  if (clientGone) {
    if (clientGone.aborted) controller.abort();
    else clientGone.addEventListener('abort', abortOnClientGone, { once: true });
  }

  let entry;
  let timedOut = false;
  let timer = null;
  try {
    const work = buildStatsEntry({
      sourceId,
      username: user,
      apiKey: account.body.apiKey,
      range: range.body,
      compare: input.compare !== false && input.compare !== '0',
      runId,
      signal: controller.signal,
    });
    // Losing the race below leaves this promise behind; its rejection is expected.
    work.catch(() => {});

    if (budgetMs > 0) {
      const budget = new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
          reject(statsTimeoutError());
        }, budgetMs);
      });
      entry = await Promise.race([work, budget]);
    } else {
      entry = await work;
    }
  } catch (error) {
    if (timedOut) {
      logEvent('warn', 'stats.timeout', { source: sourceId, budgetMs });
      return rejected('Building these statistics took too long. Try a shorter range.', 504);
    }
    if (controller.signal.aborted) {
      logEvent('warn', 'stats.cancelled', { source: sourceId });
      return rejected('The statistics request was cancelled.', 499);
    }
    const code = String(error?.code || '');
    const status =
      error?.name === 'UserNotFoundError' || code === 'user_not_found' || Number(error?.status) === 404
        ? 404
        : code.includes('rate_limited') || Number(error?.status) === 429
          ? 429
          : 502;
    logEvent('error', 'stats.fetch_failed', {
      source: sourceId,
      status,
    });
    return rejected(
      describeStatsError(error),
      status,
      status === 429 ? { 'Retry-After': '60' } : {}
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (clientGone) clientGone.removeEventListener?.('abort', abortOnClientGone);
  }

  if (cacheable) writeStatsCache(cacheRoot, key, entry);
  storage.writeStats(runId, range.body.from, range.body.to, entry);
  try {
    const meta = storage.readRunMeta(runId) || {};
    storage.writeRunMeta(runId, {
      ...meta,
      source: sourceId,
      username: user,
      statsFrom: range.body.from,
      statsTo: range.body.to,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // meta is only a prefill hint
  }

  const response = NextResponse.json(publicEntry(entry, false));
  if (getRunId(request) !== runId) {
    response.cookies.set(RUN_COOKIE, runId, runCookieOptions());
  }
  return response;
}

async function GETHandler(request) {
  // A link cannot carry a Turnstile token; when the instance enforces human
  // verification, fetching must go through the form (POST).
  if (process.env.TURNSTILE_SECRET_KEY) {
    return rejected('Fetching statistics needs the form on this instance.', 403);
  }
  const params = request.nextUrl.searchParams;
  return handle({
    request,
    input: {
      source: params.get('source'),
      username: params.get('username'),
      apiKey: params.get('apiKey'),
      from: params.get('from'),
      to: params.get('to'),
      compare: params.get('compare'),
    },
  });
}

async function POSTHandler(request) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return rejected(parsed.error, parsed.status);
  return handle({ request, input: parsed.body });
}

export const GET = jsonRoute(GETHandler, 'stats');
export const POST = jsonRoute(POSTHandler, 'stats');
