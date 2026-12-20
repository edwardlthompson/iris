import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const page = readFileSync(join(www, "ladder-plan-view.js"), "utf8");

describe("the Routing ladder page draws every list with its bar", () => {
  it("builds each list from the shared bar rows, not the old plain list", () => {
    expect(page).toContain(
      'import { ROUTING_ROW_CSS, routingBarRowsHtml, tierLegendHtml } from "./ladder-routing-chart.js";',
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
