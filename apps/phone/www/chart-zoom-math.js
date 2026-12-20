/**
 * Zoom and pan for a chart, as pure math (no DOM). A view is the scale of the chart's stage and its offset inside the
 * viewport, in pixels. Every function returns a new view, clamped so the stage never leaves the viewport.
 */
export const MIN_SCALE = 1;
export const MAX_SCALE = 6;
export const WHEEL_STEP = 1.15;
export const RESET_VIEW = Object.freeze({ scale: 1, x: 0, y: 0 });

export function clampScale(scale, min = MIN_SCALE, max = MAX_SCALE) {
  if (!Number.isFinite(scale)) return min;
  return Math.min(max, Math.max(min, scale));
}

/** Keeps the stage inside the viewport. At scale 1 the stage cannot move at all. */
export function clampPan(view, width, height) {
  const minX = width - width * view.scale;
  const minY = height - height * view.scale;
  return {
    scale: view.scale,
    x: Math.min(0, Math.max(minX, view.x)),
    y: Math.min(0, Math.max(minY, view.y)),
  };
}

/** Zooms by `factor` around the point (px, py) of the viewport, which stays under the pointer or the fingers' midpoint. */
export function zoomAt(view, factor, px, py, width, height) {
  const scale = clampScale(view.scale * factor);
  const k = scale / view.scale;
  return clampPan({ scale, x: px - (px - view.x) * k, y: py - (py - view.y) * k }, width, height);
}

/** Moves the stage by (dx, dy) pixels, within the viewport. */
export function panBy(view, dx, dy, width, height) {
  return clampPan({ scale: view.scale, x: view.x + dx, y: view.y + dy }, width, height);
}

/**
 * One frame of a pinch. The scale follows the distance between the two fingers, and the stage follows their midpoint,
 * both measured from where the pinch began.
 */
export function pinchFrame(startView, startDist, startMid, dist, mid, width, height) {
  const ratio = startDist > 0 ? dist / startDist : 1;
  const zoomed = zoomAt(startView, ratio, startMid.x, startMid.y, width, height);
  return panBy(zoomed, mid.x - startMid.x, mid.y - startMid.y, width, height);
}

/** The CSS transform that draws a view. */
export function transformFor(view) {
  return `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}
