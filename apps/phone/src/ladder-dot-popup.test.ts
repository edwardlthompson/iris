import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dotPopupPlacement } from "../www/ladder-dot-popup.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const CHART = { width: 400, height: 300 };
const POP = { width: 120, height: 60 };
const dotAt = (left: number, top: number) => ({ left, top, width: 10, height: 10 });

type Box = { left: number; top: number; width: number; height: number };

// The box the popup occupies: the placed corner, its width, and its height as the placement caps it.
function boxOf(
  spot: { left: number; top: number; maxHeight: number },
  size: { width: number; height: number },
): Box {
  return {
    left: spot.left,
    top: spot.top,
    width: size.width,
    height: Math.min(size.height, spot.maxHeight),
  };
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

function insideChart(box: Box, chart: { width: number; height: number }): boolean {
  return (
    box.left >= 0 &&
    box.top >= 0 &&
    box.left + box.width <= chart.width &&
    box.top + box.height <= chart.height
  );
}

describe("the information popup for a dot sits beside the dot", () => {
  it("is centred over the dot when there is room above it", () => {
    const spot = dotPopupPlacement(dotAt(200, 150), CHART, POP);
    expect({ left: spot.left, top: spot.top }).toEqual({ left: 145, top: 80 });
  });

  it("stays inside the chart's right edge", () => {
    expect(dotPopupPlacement(dotAt(390, 150), CHART, POP).left).toBe(280);
  });

  it("stays inside the chart's left edge", () => {
    expect(dotPopupPlacement(dotAt(2, 150), CHART, POP).left).toBe(0);
  });

  it("drops below the dot when there is no room above it", () => {
    expect(dotPopupPlacement(dotAt(200, 20), CHART, POP).top).toBe(40);
  });

  it("sits beside the dot when it fits neither above nor below", () => {
    // A short chart: above and below each leave less room than the popup needs, so it goes to the dot's left.
    const short = { width: 400, height: 100 };
    const spot = dotPopupPlacement(dotAt(200, 40), short, { width: 120, height: 80 });
    expect(spot.left).toBe(70);
  });

  it("caps the popup's height to the room on the side it uses", () => {
    // Neither side fits whole and the left and right are too narrow, so it takes the taller side, capped to its room.
    const short = { width: 300, height: 200 };
    const spot = dotPopupPlacement(dotAt(150, 100), short, { width: 260, height: 227 });
    expect(spot.top).toBe(0);
    expect(spot.maxHeight).toBe(90);
  });

  it("never covers the dot, wherever the dot is on the chart", () => {
    const charts = [CHART, { width: 379, height: 380 }, { width: 300, height: 200 }];
    const sizes = [POP, { width: 260, height: 227 }];
    for (const chart of charts) {
      for (const size of sizes) {
        for (let left = 0; left <= chart.width - 10; left += 17) {
          for (let top = 0; top <= chart.height - 10; top += 13) {
            const dot = dotAt(left, top);
            const box = boxOf(dotPopupPlacement(dot, chart, size), size);
            expect(insideChart(box, chart), `inside the chart, dot at ${left},${top}`).toBe(true);
            expect(overlaps(box, dot), `clear of the dot, dot at ${left},${top}`).toBe(false);
          }
        }
      }
    }
  });
});

describe("the model chart's popup and its redraws", () => {
  it("ladder-view.js places the popup with the pure rule, outside the zoom stage, and can close it", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    expect(view).toMatch(/import \{ dotPopupPlacement \} from "\.\/ladder-dot-popup\.js";/);
    expect(view).toMatch(/<div class="lpop" id="lPop" hidden><\/div>/);
    expect(view).toMatch(/data-pop-close/);
    expect(view).toMatch(/\.lpop\{/);
  });

  it("a zoom or pan hides the popup, since the dots move under it", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    expect(view).toMatch(/chartmove/);
    const zoom = readFileSync(join(www, "chart-zoom.js"), "utf8");
    expect(zoom).toMatch(/dispatchEvent\(new Event\("chartmove", \{ bubbles: true \}\)\)/);
  });

  it("a status refresh that changes nothing leaves the chart alone, so its zoom and open popup survive", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    expect(view).toMatch(/const html = markup\(colourMode\);/);
    expect(view).toMatch(/if \(html !== drawnHtml\)/);
    // Every write of the chart's HTML outside the guard clears what was drawn: the unavailable message, the loading
    // message, and a fresh open.
    expect(view.match(/drawnHtml = "";/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("the popup is measured at its natural size, then capped to its placement", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    expect(view).toMatch(/pop\.style\.maxHeight = "";/);
    expect(view).toMatch(/pop\.style\.maxHeight = `\$\{spot\.maxHeight\}px`;/);
  });

  it("long labels and values wrap inside the popup rather than running off its edge", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    expect(view).toMatch(
      /\.lpop dl\{display:grid;grid-template-columns:minmax\(0,2fr\) minmax\(0,3fr\)/,
    );
    expect(view).toMatch(/\.lpop dd\{margin:0;min-width:0;overflow-wrap:anywhere\}/);
  });

  it("the list scrolls inside the popup, so the close button stays put", () => {
    const view = readFileSync(join(www, "ladder-view.js"), "utf8");
    // The scroll area is a child of the popup, and the close button is a sibling of it, not inside it.
    expect(view).toMatch(/<div class="lpopBody">\$\{detailHtml\(card\)\}<\/div>\$\{POP_CLOSE\}/);
    expect(view).toMatch(/\.lpopBody\{[^}]*overflow-y:auto/);
  });
});
