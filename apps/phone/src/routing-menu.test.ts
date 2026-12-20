import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const toolsUi = readFileSync(resolve(here, "../www/tools-ui.js"), "utf8");

describe("Coding Setup routing menu", () => {
  it("lists every routing method, not only Auto and Manual", () => {
    const ids = [...toolsUi.matchAll(/\{ id: "(\w+)", label: "\w+", hint: /g)].map((m) => m[1]);
    expect(ids).toEqual(["auto", "manual", "savings", "balanced", "expensive"]);
  });

  it("paints the menu from the full preset list", () => {
    expect(toolsUi).toContain("const modes = PRESETS.map((p) => {");
    expect(toolsUi).not.toContain('filter((p) => p.id === "auto" || p.id === "manual")');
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
