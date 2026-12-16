// Pinch to zoom and pan for a chart. The math is in chart-zoom-math.js; this file reads pointers and the wheel.
import { RESET_VIEW, WHEEL_STEP, panBy, pinchFrame, transformFor, zoomAt } from "./chart-zoom-math.js";

const DOUBLE_TAP_MS = 320;
const DRAG_SLOP_PX = 6;

/**
 * Makes a chart viewport (a `[data-zoom]` element holding a `.zoomStage`) pan and zoom. Touch: two fingers pinch, and one
 * finger pans once zoomed. Desktop: the wheel zooms around the pointer, and a drag pans. A double tap or double click
 * resets. Binding the same viewport twice does nothing.
 */
export function bindChartZoom(viewport) {
  const stage = viewport?.querySelector(":scope > .zoomStage");
  if (!stage || viewport.dataset.zoomBound === "1") return;
  viewport.dataset.zoomBound = "1";
  let view = { ...RESET_VIEW };
  const pointers = new Map();
  let gesture = null;
  let dragged = false;
  let lastDown = 0;

  const box = () => ({ w: viewport.clientWidth || 1, h: viewport.clientHeight || 1 });
  const local = (ev) => {
    const r = viewport.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const points = () => [...pointers.values()];
  const midpoint = () => {
    const [a, b] = points();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const spread = () => {
    const [a, b] = points();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const paint = () => {
    stage.style.transform = transformFor(view);
    // The popup and any other overlay on the chart listen for this, since the dots have moved under them.
    viewport.dispatchEvent(new Event("chartmove", { bubbles: true }));
    viewport.dataset.zoomed = view.scale > 1 ? "1" : "0";
    // Zoomed, the chart takes every touch; at rest, a vertical swipe still scrolls the page past it.
    viewport.style.touchAction = view.scale > 1 ? "none" : "pan-y";
  };
  // A new gesture starts from the view as it is now, so a pinch or a drag never jumps.
  const restart = () => {
    if (pointers.size >= 2) gesture = { view, dist: spread(), mid: midpoint() };
    else if (pointers.size === 1) gesture = { view, mid: points()[0] };
    else gesture = null;
  };

  viewport.addEventListener("pointerdown", (ev) => {
    if (ev.target?.closest?.("#lPop")) return;
    const now = Date.now();
    if (pointers.size === 0 && now - lastDown < DOUBLE_TAP_MS) {
      view = { ...RESET_VIEW };
      paint();
    }
    lastDown = pointers.size === 0 ? now : 0;
    pointers.set(ev.pointerId, local(ev));
    dragged = false;
    restart();
  });

  viewport.addEventListener("pointermove", (ev) => {
    if (!pointers.has(ev.pointerId) || !gesture) return;
    pointers.set(ev.pointerId, local(ev));
    const { w, h } = box();
    if (pointers.size >= 2) {
      dragged = true;
      viewport.setPointerCapture?.(ev.pointerId);
      view = pinchFrame(gesture.view, gesture.dist, gesture.mid, spread(), midpoint(), w, h);
      paint();
    } else {
      const p = points()[0];
      const dx = p.x - gesture.mid.x;
      const dy = p.y - gesture.mid.y;
      if (Math.hypot(dx, dy) > DRAG_SLOP_PX) {
        dragged = true;
        if (view.scale > 1) {
          viewport.setPointerCapture?.(ev.pointerId);
          view = panBy(gesture.view, dx, dy, w, h);
          paint();
        }
      }
    }
  });

  const release = (ev) => {
    pointers.delete(ev.pointerId);
    restart();
  };
  viewport.addEventListener("pointerup", release);
  viewport.addEventListener("pointercancel", release);

  // A drag that ends on a dot is a pan, not a tap on the dot.
  viewport.addEventListener(
    "click",
    (ev) => {
      if (!dragged) return;
      dragged = false;
      ev.stopPropagation();
      ev.preventDefault();
    },
    true,
  );

  viewport.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const { w, h } = box();
      const p = local(ev);
      view = zoomAt(view, ev.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, p.x, p.y, w, h);
      paint();
    },
    { passive: false },
  );
  paint();
}

/** Binds every zoomable chart under `root`. Safe to call after each render, and a no-op without a DOM root. */
export function bindZoomCharts(root) {
  if (typeof root?.querySelectorAll !== "function") return;
  root.querySelectorAll("[data-zoom]").forEach((el) => bindChartZoom(el));
}
