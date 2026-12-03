/**
 * Size of the tag cloud in the report.
 *
 * `REPORT_WORDCLOUD_TAG_COUNT` (and the sidebar slider) pick how many words are
 * drawn; the font range shrinks as the cloud grows so a 30-word cloud still fits
 * the 1080x1920 page.
 */

export const DEFAULT_WORDCLOUD_TAG_COUNT = 30;
export const MIN_WORDCLOUD_TAG_COUNT = 1;
export const MAX_WORDCLOUD_TAG_COUNT = 30;

/** An integer inside 1…30, otherwise the fallback (invalid input is ignored). */
export function normalizeWordCloudTagCount(value, { fallback = DEFAULT_WORDCLOUD_TAG_COUNT } = {}) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= MIN_WORDCLOUD_TAG_COUNT && value <= MAX_WORDCLOUD_TAG_COUNT
      ? value
      : fallback;
  }
  if (typeof value !== 'string' || !/^\s*\d+\s*$/.test(value)) return fallback;
  const count = Number.parseInt(value.trim(), 10);
  return count >= MIN_WORDCLOUD_TAG_COUNT && count <= MAX_WORDCLOUD_TAG_COUNT ? count : fallback;
}

/**
 * Orders tags for a cloud layout: the heaviest tag sits at the visual centre
 * and the lighter ones alternate outward (right, left, right, …). A wrapped,
 * centre-aligned flow then reads as a cloud with a focal point instead of a
 * ranked list, while every word is kept and the result stays deterministic.
 *
 * The ranking itself does not change: count desc, then name asc, then the
 * original order for exact ties.
 */
export function orderCloudWords(tags) {
  const entries = (Array.isArray(tags) ? tags : [])
    .map((tag, index) => ({
      ...tag,
      name: String(tag?.name ?? '').trim(),
      count: Number(tag?.count) || 0,
      _index: index,
    }))
    .filter((tag) => tag.name && tag.count > 0);

  entries.sort(
    (left, right) =>
      right.count - left.count ||
      left.name.localeCompare(right.name, 'en') ||
      left._index - right._index
  );

  if (entries.length === 0) return [];

  const centre = Math.floor((entries.length - 1) / 2);
  const ordered = new Array(entries.length);
  for (let rank = 0; rank < entries.length; rank += 1) {
    const step = Math.ceil(rank / 2);
    const position = rank === 0 ? centre : rank % 2 === 1 ? centre + step : centre - step;
    ordered[position] = entries[rank];
  }

  return ordered.filter(Boolean).map(({ _index, ...tag }) => tag);
}

/**
 * Font range for a cloud of `count` words. Up to `baseCount` words keep the
 * designed range; beyond that both sizes shrink proportionally, with a floor
 * that stays readable.
 */
export function scaleWordCloudSizes(count, { minSize, maxSize, baseCount }) {
  const size = Math.min(
    MAX_WORDCLOUD_TAG_COUNT,
    Math.max(MIN_WORDCLOUD_TAG_COUNT, Number.isInteger(count) ? count : baseCount)
  );
  if (size <= baseCount) return { minSize, maxSize };
  const factor = baseCount / size;
  const scaledMin = Math.max(10, Math.round(minSize * factor));
  return { minSize: scaledMin, maxSize: Math.max(scaledMin * 2, Math.round(maxSize * factor)) };
}
