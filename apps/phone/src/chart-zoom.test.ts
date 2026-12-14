import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  RESET_VIEW,
  clampPan,
  clampScale,
  panBy,
  pinchFrame,
  transformFor,
  zoomAt,
} from "../www/chart-zoom-math.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const W = 400;
const H = 300;

describe("zoom bounds", () => {
  it("the scale stays between 1 and 6, and a bad value is 1", () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(99)).toBe(6);
    expect(clampScale(Number.NaN)).toBe(1);
    expect(clampScale(2.5)).toBe(2.5);
  });
});

describe("zooming keeps the point under the pointer still", () => {
  it("the stage point under the pointer is the same before and after a zoom", () => {
    const px = 100;
    const py = 50;
    const after = zoomAt(RESET_VIEW, 2, px, py, W, H);
    expect(after.scale).toBe(2);
    // The stage point under the pointer: (px - view.x) / view.scale before, and the same point after.
    expect((px - after.x) / after.scale).toBeCloseTo((px - RESET_VIEW.x) / RESET_VIEW.scale);
    expect((py - after.y) / after.scale).toBeCloseTo((py - RESET_VIEW.y) / RESET_VIEW.scale);
  });

  it("never zooms past the maximum, however far the wheel turns", () => {
    let v = { ...RESET_VIEW };
    for (let i = 0; i < 50; i++) v = zoomAt(v, 1.5, 200, 150, W, H);
    expect(v.scale).toBe(6);
  });

  it("zooming back out to 1 puts the stage at the origin", () => {
    const zoomed = zoomAt(RESET_VIEW, 3, 200, 150, W, H);
    const back = zoomAt(zoomed, 1 / 3, 200, 150, W, H);
    expect(back.scale).toBeCloseTo(1);
    expect(back.x).toBeCloseTo(0);
    expect(back.y).toBeCloseTo(0);
  });
});

describe("panning stays inside the viewport", () => {
  it("a stage at scale 1 cannot move", () => {
    expect(panBy(RESET_VIEW, 50, 50, W, H)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("a zoomed stage moves, but not past its edges", () => {
    const zoomed = zoomAt(RESET_VIEW, 2, 0, 0, W, H);
    const moved = panBy(zoomed, -1000, -1000, W, H);
    expect(moved.x).toBeCloseTo(-400);
    expect(moved.y).toBeCloseTo(-300);
    expect(panBy(zoomed, 1000, 1000, W, H)).toEqual({ scale: 2, x: 0, y: 0 });
  });

  it("clampPan pulls an off-screen view back in", () => {
    expect(clampPan({ scale: 2, x: 50, y: 40 }, W, H)).toEqual({ scale: 2, x: 0, y: 0 });
  });
});

describe("a pinch", () => {
  it("doubling the distance between the fingers doubles the scale", () => {
    const v = pinchFrame(RESET_VIEW, 100, { x: 200, y: 150 }, 200, { x: 200, y: 150 }, W, H);
    expect(v.scale).toBeCloseTo(2);
  });

  it("moving the fingers' midpoint pans the stage with it", () => {
    const start = zoomAt(RESET_VIEW, 2, 200, 150, W, H);
    const moved = pinchFrame(start, 100, { x: 200, y: 150 }, 100, { x: 180, y: 150 }, W, H);
    expect(moved.scale).toBeCloseTo(2);
    expect(moved.x).toBeCloseTo(-220);
    expect(moved.y).toBeCloseTo(-150);
  });

  it("the transform string moves and scales the stage", () => {
    expect(transformFor({ scale: 2, x: -10, y: 5 })).toBe("translate(-10px, 5px) scale(2)");
  });
});

describe("the model chart is wired for zoom and pan", () => {
  it("the chart is a zoom viewport with a stage, and the axis labels stay outside the stage", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    expect(view).toMatch(/<div class="lchart" data-zoom><div class="zoomStage">/);
    expect(view).toMatch(/<\/svg>\$\{dots\}<\/div>` \+\n\s*`<span class="laxis-y">Score<\/span>/);
    expect(view).toMatch(/bindZoomCharts\(root\);/);
  });

  it("the page still scrolls at rest, and a zoomed chart takes every touch", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    expect(css).toMatch(/\[data-zoom\] \{ touch-action: pan-y; \}/);
    expect(css).toMatch(/\.lchart > \.zoomStage \{ position: absolute; inset: 0; \}/);
    const bind = readFileSync(join(www, "chart-zoom.js"), "utf8");
    expect(bind).toMatch(/viewport\.style\.touchAction = view\.scale > 1 \? "none" : "pan-y";/);
  });

  it("the stage is not rasterized: no will-change, so the vector chart stays sharp when zoomed", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    const rule = css.match(/\.zoomStage \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toMatch(/transform-origin: 0 0;/);
    expect(rule).not.toMatch(/will-change/);
  });
});
