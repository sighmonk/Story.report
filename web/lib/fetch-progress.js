/**
 * What a long `/stats` fetch is doing, in words the visitor can read while the
 * request runs.
 *
 * A cold year fetch pages through ListenBrainz and then resolves genres at one
 * MusicBrainz request per second, so a single "Fetching…" line looked frozen.
 * The stages are elapsed-time hints rather than server events: the route is one
 * request, so the browser cannot know the real stage, and pretending otherwise
 * would be inventing progress. The wording stays honest — "still working", never
 * a percentage.
 */

export const FETCH_STAGES = [
  { afterMs: 0, text: 'Fetching your listens for this period…' },
  { afterMs: 8000, text: 'Still fetching — long ranges page through the provider.' },
  { afterMs: 25000, text: 'Resolving genres for the top artists (MusicBrainz allows one request per second)…' },
  { afterMs: 60000, text: 'Still working — a whole year can take a couple of minutes. Nothing is stuck.' },
];

/** `m:ss`, or `h:mm:ss` past an hour. Negative or invalid input reads `0:00`. */
export function formatElapsed(ms) {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** The hint for an elapsed time; the latest stage that has started wins. */
export function fetchStage(elapsedMs) {
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  let current = FETCH_STAGES[0];
  for (const stage of FETCH_STAGES) {
    if (elapsed >= stage.afterMs) current = stage;
  }
  return current.text;
}
