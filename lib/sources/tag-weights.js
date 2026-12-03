/**
 * Turns per-artist tags into one weighted ranking.
 *
 * MusicBrainz and Last.fm both give every tag a vote count (Jamiroquai:
 * `acid jazz 11`, `funk 6`, `disco 1`), but the adapters used to throw it away
 * and add the artist once per tag, so a one-vote tag carried the same weight as
 * the artist's dominant genre. Here a tag is worth
 * `artistPlaycount × tagWeight / strongest tag of that artist`: the artist stays
 * the primary signal and the votes order the genres inside it.
 */

/** Accepts a string or `{ name, weight | count }`; returns `{ name, weight }` or null. */
export function normalizeTag(tag) {
  if (typeof tag === 'string') {
    const name = tag.trim();
    return name ? { name, weight: 1 } : null;
  }
  const name = String(tag?.name ?? '').trim();
  if (!name) return null;
  const weight = Number(tag?.weight ?? tag?.count);
  return { name, weight: Number.isFinite(weight) && weight > 0 ? weight : 1 };
}

/**
 * `artistTags`: `[{ name, tags: [string | { name, weight }], playcount? }]`.
 * `playcounts`: optional `Map<artistName, number>` (falls back to each entry's
 * own `playcount`). Returns `[{ name, count }]`, heaviest first.
 */
export function combineTagWeights(artistTags, playcounts = null, limit = 50) {
  const totals = new Map();

  for (const entry of Array.isArray(artistTags) ? artistTags : []) {
    const tags = (Array.isArray(entry?.tags) ? entry.tags : []).map(normalizeTag).filter(Boolean);
    if (tags.length === 0) continue;

    const rawPlaycount = playcounts?.get?.(entry.name) ?? entry.playcount ?? 1;
    const playcount = Number(rawPlaycount) > 0 ? Number(rawPlaycount) : 1;
    const peak = Math.max(...tags.map((tag) => tag.weight));

    for (const tag of tags) {
      const contribution = playcount * (tag.weight / peak);
      totals.set(tag.name, (totals.get(tag.name) || 0) + contribution);
    }
  }

  return [...totals.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'en'))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count: Math.max(1, Math.round(count)) }));
}
