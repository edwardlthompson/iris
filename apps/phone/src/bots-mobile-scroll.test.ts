import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, "../www/css/bots-tab.css"), "utf8");

// On a phone the Bots view must fill the area above the tab bar and scroll inside it. A view that grows to its content
// runs under the tab bar, so Save Bot cannot be reached and the results cannot be scrolled.
describe("bots view on a phone", () => {
  const mobile = css.slice(css.indexOf("@media (max-width: 720px)"));

  it("fills the area above the tab bar instead of growing to its content", () => {
    expect(mobile).toMatch(/#botsView\.active \{[^}]*position: absolute;[^}]*inset: 0;/);
    expect(mobile).not.toMatch(/#botsView\.active \{[^}]*position: relative;/);
  });

  it("scrolls the results and the bot form inside the detail pane", () => {
    expect(mobile).toMatch(/#botsView\.mobile-detail \.botsMain \{[^}]*overflow-y: auto;/);
    expect(mobile).toMatch(/#botsView\.mobile-detail \.botsMain \{[^}]*min-height: 0;/);
  });

  it("keeps the bot list scrollable", () => {
    expect(mobile).toMatch(/#botsView\.mobile-list \.botsRail \{[^}]*flex: 1;/);
    expect(css).toMatch(/\.botsRail \{[^}]*overflow-y: auto;/);
  });
});
