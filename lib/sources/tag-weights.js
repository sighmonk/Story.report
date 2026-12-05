/**
 * Turns per-artist tags into one weighted ranking.
 *
 * MusicBrainz and Last.fm both give every tag a vote count (Jamiroquai:
 * `acid jazz 11`, `funk 6`, `disco 1`), but the adapters used to throw it away
 * and add the artist once per tag, so a one-vote tag carried the same weight as
 * the artist's dominant genre. Here an entity's plays are split across its tags
 * by vote share (`tagWeight / sum of the entity's tag weights`): the votes
 * order the genres inside it, the tags of one entity add up to its playcount
 * instead of repeating it, and values stay comparable between entities whose
 * tags all carry a single vote (the usual MusicBrainz release).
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
 * `artistTags`: `[{ name, tags: [string | { name, weight, kind? }], playcount? }]`.
 * `playcounts`: optional `Map<artistName, number>` (falls back to each entry's
 * own `playcount`). Returns `[{ name, count, kind? }]`, heaviest first.
 */
export function combineTagWeights(artistTags, playcounts = null, limit = 50) {
  const totals = new Map();
  const kinds = new Map();

  for (const entry of Array.isArray(artistTags) ? artistTags : []) {
    const parsed = (Array.isArray(entry?.tags) ? entry.tags : [])
      .map((raw) => ({ raw, tag: normalizeTag(raw) }))
      .filter((item) => item.tag);
    if (parsed.length === 0) continue;

    const rawPlaycount = playcounts?.get?.(entry.name) ?? entry.playcount ?? 1;
    const playcount = Number(rawPlaycount) > 0 ? Number(rawPlaycount) : 1;
    const totalWeight = parsed.reduce((sum, item) => sum + item.tag.weight, 0);

    for (const { raw, tag } of parsed) {
      // `kind` is optional: the ListenBrainz pool carries `genre` / `tag`.
      const kind = raw?.kind === 'genre' || raw?.kind === 'tag' ? raw.kind : null;
      if (kind && (kind === 'genre' || !kinds.has(tag.name))) kinds.set(tag.name, kind);
      const contribution = playcount * (tag.weight / totalWeight);
      totals.set(tag.name, (totals.get(tag.name) || 0) + contribution);
    }
  }

  return [...totals.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'en'))
    .slice(0, limit)
    .map(([name, count]) => ({
      name,
      count: Math.max(1, Math.round(count)),
      ...(kinds.has(name) ? { kind: kinds.get(name) } : {}),
    }));
}
