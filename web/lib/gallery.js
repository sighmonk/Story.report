/**
 * Index arithmetic for the wrapped slide gallery (pure, no DOM).
 *
 * The viewer wraps around at both ends, so ArrowRight on the last slide opens
 * the first one and ArrowLeft on the first opens the last.
 */

/** @param {number} index @param {number} delta @param {number} count */
export function stepIndex(index, delta, count) {
  if (!Number.isInteger(count) || count <= 0) return 0;
  const current = Number.isInteger(index) ? index : 0;
  return ((current + delta) % count + count) % count;
}
