import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

// The routing ladder page and the model ladder chart are drawn from the last status. These checks keep them in step
// with a status that arrives after they open, such as the one the host sends right after pairing.
describe("routing ladder and model ladder follow the host's status", () => {
  const boot = read("boot.js");

  it("repaints the routing page and the chart when a status is applied", () => {
    const start = boot.indexOf("function applySnap(");
    const end = boot.indexOf("function connect(", start);
    const applySnap = boot.slice(start, end);
    expect(applySnap).toContain("repaintLadderPlanSheet(ladderPlan)");
    expect(applySnap).toContain("ladder.refresh()");
  });

  it("asks the host for a fresh status when the model ladder opens", () => {
    expect(boot).toMatch(
      /onLadder: \(\) => \{[\s\S]*?ws\?\.send\(JSON\.stringify\(\{ type: "status" \}\)\);\s*ladder\.open\(\);/,
    );
  });

  // The Routing ladder menu item opens the line-fill chart on the routing category, not the text list.
  it("opens the line-fill chart on the routing category from the Routing ladder menu item", () => {
    expect(boot).toMatch(
      /onRoutingLadder: \(\) => \{[\s\S]*?ws\?\.send\(JSON\.stringify\(\{ type: "status" \}\)\);\s*ladder\.open\(\{ category: ROUTING_CATEGORY \}\);/,
    );
    expect(boot).toMatch(/import \{[^}]*\bROUTING_CATEGORY\b[^}]*\} from "\.\/ladder-view\.js"/);
    expect(boot).not.toMatch(
      /onRoutingLadder: \(\) => \{[\s\S]*?openLadderPlanSheet\(ladderPlan\)/,
    );
  });

  it("gives the chart a refresh that keeps the open state", () => {
    expect(read("ladder-view.js")).toMatch(/return \{ open, close, refresh, isOpen/);
  });

  it("shows a loading note, not an empty list, before the first plan arrives", () => {
    const planView = read("ladder-plan-view.js");
    expect(planView).toContain("Loading the routing ladder from your Iris host.");
    expect(planView).toContain('textContent !== "Routing ladder"');
  });

  // Regression: the closed page keeps its heading, so the repaint must check the open state or it reopens full-screen.
  it("repaints the routing page only while it is open, so a closed page does not pop up", () => {
    const planView = read("ladder-plan-view.js");
    const start = planView.indexOf("export function repaintLadderPlanSheet(");
    const body = planView.slice(start, planView.indexOf("\n}", start));
    expect(body).toContain('classList.contains("open")');
    expect(body.indexOf('classList.contains("open")')).toBeLessThan(
      body.indexOf("openSheet(ladderPlanHtml"),
    );
  });
});
