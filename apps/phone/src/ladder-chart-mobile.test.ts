import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const ladder = readFileSync(join(www, "ladder-view.js"), "utf8");

/** A method two spaces in, from its header to its closing brace. */
function methodBody(header: string): string {
  const start = ladder.indexOf(header);
  expect(start, header).toBeGreaterThan(-1);
  const end = ladder.indexOf("\n  }\n", start);
  expect(end, header).toBeGreaterThan(start);
  return ladder.slice(start, end);
}

/** The phone-width media query of the overlay's stylesheet, from its keyword to its closing brace. */
const phoneCss = (() => {
  const start = ladder.indexOf("@media (max-width: 720px)");
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = ladder.indexOf("{", start); i < ladder.length; i += 1) {
    if (ladder[i] === "{") depth += 1;
    if (ladder[i] === "}") {
      depth -= 1;
      if (depth === 0) return ladder.slice(start, i + 1);
    }
  }
  throw new Error("the phone media query is not closed");
})();

describe("the model chart on a phone", () => {
  it("scrolls the whole overlay, so the list under the chart can be reached", () => {
    expect(phoneCss).toMatch(/\.ladder\{[^}]*overflow-y:auto/);
  });

  it("stacks the chart above the list, and neither one shrinks to fit the screen", () => {
    expect(phoneCss).toMatch(/\.lbody\{[^}]*flex-direction:column/);
    expect(phoneCss).toMatch(/\.lchart\{[^}]*flex:0 0 auto/);
    expect(phoneCss).toMatch(/\.llist\{[^}]*max-height:none/);
  });

  it("gives the list its full height, not a slice of the screen", () => {
    expect(phoneCss).not.toContain("max-height:28vh");
  });

  it("lets the header's controls wrap onto their own lines", () => {
    expect(phoneCss).toMatch(/\.lhead\{[^}]*flex-wrap:wrap/);
  });
});

describe("the legend", () => {
  it("can be hidden and shown from a Legend switch, and the choice is kept", () => {
    expect(ladder).toContain('id="lLegend"');
    expect(ladder).toContain('root.classList.toggle("no-legend", !showLegend)');
    expect(ladder).toMatch(/\.ladder\.no-legend \.llegend/);
    expect(ladder).toContain(
      "writeJson(PREFS_KEY, { category, showNames, showLines, hideUntested, frontierOnly, showLegend });",
    );
  });

  it("starts hidden on a phone, where it crowds the chart, and shown on a larger screen", () => {
    expect(ladder).toMatch(/matchMedia\?\.\("\(max-width: 720px\)"\)/);
  });
});

describe("the dot popup", () => {
  it("is all a dot opens: the panel under the chart is left as it was", () => {
    const body = methodBody("function showDot(");
    expect(body).toContain("detailHtml(card)");
    expect(body).not.toContain("show(card)");
    expect(body).not.toContain("#lDetail");
    expect(body).not.toContain("detail.innerHTML");
  });

  it("has a close icon in its upper right corner", () => {
    expect(ladder).toContain('class="lpopClose" data-pop-close aria-label="Close details"');
    expect(ladder).toMatch(/\.lpopClose\{[^}]*position:absolute;top:6px;right:6px/);
  });

  it("closes when a tap lands on an empty part of the chart", () => {
    const body = methodBody("function onClick(");
    // A dot opens the popup and returns. Any other tap reaches the hide before the list-row check.
    const dotAt = body.indexOf("return showDot(");
    expect(dotAt).toBeGreaterThan(-1);
    const hideAt = body.indexOf("hidePop();", dotAt);
    expect(hideAt).toBeGreaterThan(dotAt);
    expect(hideAt).toBeLessThan(body.indexOf('closest("[data-i]")'));
  });
});
