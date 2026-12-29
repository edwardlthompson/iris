import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Dec 2026: on a phone the Live view's options panel (the filter, pacing and speech settings) had no height limit, so its
 * bottom rows, the Accent select among them, ran past the bottom of the screen and could not be scrolled to. The panel is
 * bounded to the screen and scrolls itself, and it clears the phone's bottom bar.
 */
const css = readFileSync(new URL("../www/css/remote-b.css", import.meta.url), "utf8");

function ruleOf(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
}

describe("the Live view options panel scrolls and stays on the screen", () => {
  const panel = ruleOf("#paneLiveView .leFilter");

  it("is bounded to the screen height, so it cannot grow past the bottom", () => {
    expect(panel).toMatch(/max-height:\s*[^;]*vh/);
    expect(panel).toMatch(/min-height:\s*0/);
  });

  it("scrolls itself, and does not pass a scroll on to the page behind it", () => {
    expect(panel).toMatch(/overflow-y:\s*auto/);
    expect(panel).toMatch(/overscroll-behavior:\s*contain/);
  });

  it("keeps its last row clear of the phone's bottom bar", () => {
    expect(panel).toMatch(/env\(safe-area-inset-bottom/);
  });

  it("the speech settings are inside that panel, so they scroll with it", () => {
    const html = readFileSync(new URL("../www/live-edit-ui.js", import.meta.url), "utf8");
    expect(html).toMatch(
      /<div class="leFilter" id="leFilter"[^>]*>\$\{filterPanelHtml\(enabled\)\}\$\{channels\}\$\{pacing\}<\/div>/,
    );
  });
});
