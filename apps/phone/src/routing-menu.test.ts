import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const toolsUi = readFileSync(resolve(here, "../www/tools-ui.js"), "utf8");

describe("Coding Setup routing menu", () => {
  it("shows Spending with only Auto and Manual, nesting Tiers Auto may use under Auto (S91-03)", () => {
    expect(toolsUi).toContain("<h4>Spending</h4>");
    expect(toolsUi).toContain('PRESETS.filter((p) => p.id === "auto" || p.id === "manual")');
    expect(toolsUi).toContain("Tiers Auto may use");
    expect(toolsUi.indexOf('data-preset="${p.id}"')).toBeLessThan(
      toolsUi.indexOf("Tiers Auto may use"),
    );
    expect(toolsUi).toContain("includeAutoToggle: true");
  });

  it("still recognizes legacy preset names in PRESETS for existing saved prefs", () => {
    const ids = [...toolsUi.matchAll(/\{ id: "(\w+)", label: "\w+", hint: /g)].map((m) => m[1]);
    expect(ids).toEqual(["auto", "manual", "savings", "balanced", "expensive"]);
  });
});

describe("Settings → Routing ladder", () => {
  const boot = readFileSync(resolve(here, "../www/boot.js"), "utf8");

  it("opens the routing ladder page with the rung bar, not only the chart", () => {
    const handler = boot.slice(boot.indexOf("onRoutingLadder: () => {"));
    const body = handler.slice(0, handler.indexOf("},"));
    expect(body).toContain("openLadderPlanSheet(ladderPlan)");
    expect(body).not.toContain("ladder.open({ category: ROUTING_CATEGORY })");
  });

  it("imports the page opener from ladder-plan-view.js", () => {
    expect(boot).toContain(
      'import { openLadderPlanSheet, repaintLadderPlanSheet } from "./ladder-plan-view.js";',
    );
  });
});
