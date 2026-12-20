import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const page = readFileSync(join(www, "ladder-plan-view.js"), "utf8");

describe("the Routing ladder page draws every list with its bar", () => {
  it("builds each list from the shared bar rows, not the old plain list", () => {
    // Prettier may put the names on separate lines, so the check reads the import block, not its layout.
    expect(page).toMatch(
      /import \{[^}]*\bROUTING_ROW_CSS\b[^}]*\}\s*from "\.\/ladder-routing-chart\.js";/,
    );
    expect(page).toMatch(
      /import \{[^}]*\broutingBarRowsHtml\b[^}]*\}\s*from "\.\/ladder-routing-chart\.js";/,
    );
    expect(page).toMatch(
      /import \{[^}]*\btierLegendHtml\b[^}]*\}\s*from "\.\/ladder-routing-chart\.js";/,
    );
    expect(page).toContain("routingBarRowsHtml(");
    expect(page).not.toContain("lpRow");
    expect(page).not.toContain("lpList");
  });

  it("adds the bar styles to the page itself, so it does not depend on the chart having opened", () => {
    expect(page).toContain('getElementById("routingRowStyle")');
    expect(page).toContain("style.textContent = ROUTING_ROW_CSS");
  });
});
