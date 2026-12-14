/**
 * Where a dot's information popup sits. It goes above the dot when there is room, below it when not, and beside it (left,
 * then right) when neither fits. It never covers the dot. When nothing fits whole, it takes the taller vertical side and is
 * capped to the room there, so it scrolls rather than covering the dot. Pure: the page measures the dot, the chart and the
 * popup, then sets the popup's left, top and max-height from this. `dot` and `chart` share one coordinate space. `size` is
 * the popup's natural width and height.
 */
const GAP_PX = 10;
/** The most of the chart's height the popup may take. It matches the stylesheet's cap. */
const MAX_HEIGHT_SHARE = 0.6;

const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);

export function dotPopupPlacement(dot, chart, size) {
  const cap = MAX_HEIGHT_SHARE * chart.height;
  const width = Math.min(size.width, chart.width);
  const height = Math.min(size.height, cap);
  const dotRight = dot.left + dot.width;
  const dotBottom = dot.top + dot.height;
  const centreLeft = clamp(dot.left + dot.width / 2 - width / 2, 0, chart.width - width);
  const centreTop = clamp(dot.top + dot.height / 2 - height / 2, 0, chart.height - height);
  const roomAbove = dot.top - GAP_PX;
  const roomBelow = chart.height - dotBottom - GAP_PX;
  const roomLeft = dot.left - GAP_PX;
  const roomRight = chart.width - dotRight - GAP_PX;

  if (roomAbove >= height) {
    return { left: centreLeft, top: roomAbove - height, maxHeight: Math.min(roomAbove, cap) };
  }
  if (roomBelow >= height) {
    return { left: centreLeft, top: dotBottom + GAP_PX, maxHeight: Math.min(roomBelow, cap) };
  }
  if (roomLeft >= width) {
    return { left: roomLeft - width, top: centreTop, maxHeight: cap };
  }
  if (roomRight >= width) {
    return { left: dotRight + GAP_PX, top: centreTop, maxHeight: cap };
  }
  // Nothing fits whole: take the taller vertical side and cap the popup to its room, so it scrolls instead.
  if (roomAbove >= roomBelow) {
    return { left: centreLeft, top: 0, maxHeight: Math.max(0, Math.min(roomAbove, cap)) };
  }
  return {
    left: centreLeft,
    top: dotBottom + GAP_PX,
    maxHeight: Math.max(0, Math.min(roomBelow, cap)),
  };
}
