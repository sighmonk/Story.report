/**
 * Pure zoom/pan arithmetic for the `/stats` treemaps.
 *
 * The viewport keeps the percentage layout untouched and transforms a canvas
 * around its centre: `{ scale, x, y }` is that transform. Keeping the maths here
 * means the component only handles events and the rules stay testable.
 */

export const TREEMAP_MIN_SCALE = 1;
export const TREEMAP_MAX_SCALE = 4;

export function clampScale(scale) {
  const value = Number(scale);
  if (!Number.isFinite(value)) return TREEMAP_MIN_SCALE;
  return Math.min(TREEMAP_MAX_SCALE, Math.max(TREEMAP_MIN_SCALE, value));
}

/**
 * Keeps the map covering its viewport: at `scale` the canvas may move at most
 * half of the overflow in each direction.
 */
export function clampOffset(x, y, scale, size = {}) {
  const width = Number(size.width) || 0;
  const height = Number(size.height) || 0;
  const maxX = ((clampScale(scale) - 1) * width) / 2;
  const maxY = ((clampScale(scale) - 1) * height) / 2;
  return {
    x: Math.min(maxX, Math.max(-maxX, Number(x) || 0)),
    y: Math.min(maxY, Math.max(-maxY, Number(y) || 0)),
  };
}

/**
 * Zooms by `factor` keeping the point under the pointer still.
 * `point` is relative to the centre of the viewport.
 */
export function zoomAtPoint(view, point, factor, size = {}) {
  const scale = clampScale((view?.scale || 1) * (factor || 1));
  if (scale === (view?.scale || 1)) return view;
  const ratio = scale / (view?.scale || 1);
  const px = Number(point?.x) || 0;
  const py = Number(point?.y) || 0;
  const offset = clampOffset(
    px - (px - (view?.x || 0)) * ratio,
    py - (py - (view?.y || 0)) * ratio,
    scale,
    size
  );
  return { scale, ...offset };
}

/** Moves the canvas by a pointer delta, clamped to the visible area. */
export function panBy(view, dx, dy, size = {}) {
  const offset = clampOffset(
    (view?.x || 0) + (Number(dx) || 0),
    (view?.y || 0) + (Number(dy) || 0),
    view?.scale || 1,
    size
  );
  return { scale: view?.scale || 1, ...offset };
}

export const TREEMAP_RESET = Object.freeze({ scale: TREEMAP_MIN_SCALE, x: 0, y: 0 });
