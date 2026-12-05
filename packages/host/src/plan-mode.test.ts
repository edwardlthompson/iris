import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendStepsToBuildPlan,
  extractPlanSteps,
  routingLine,
  wrapPlanPrompt,
} from "./plan-mode.js";

describe("plan-mode", () => {
  it("wraps prompts with a strict read-only planning instruction", () => {
    const out = wrapPlanPrompt("Let's design a dark mode toggle");
    expect(out).toContain("PLANNING MODE");
    expect(out).toContain("Do NOT edit files");
    expect(out).toContain("Let's design a dark mode toggle");
  });

  it("extracts numbered and checkbox steps from brainstorm replies", () => {
    const reply = [
      "Here is a solid approach:",
      "1. **Add theme token** in CSS variables",
      "2. Wire toggle button in settings sheet",
      "- [ ] Add unit test for theme persistence",
    ].join("\n");
    expect(extractPlanSteps(reply)).toEqual([
      "Add theme token in CSS variables",
      "Wire toggle button in settings sheet",
      "Add unit test for theme persistence",
    ]);
  });

  it("appends approved plan steps to BUILD_PLAN.md", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-plan-"));
    try {
      const res = appendStepsToBuildPlan(dir, "Mobile Bots", [
        "Build master-detail view",
        "Add voice call overlay",
      ]);
      expect(res.count).toBe(2);
      const md = readFileSync(res.file, "utf8");
      expect(md).toContain("## Plan: Mobile Bots");
      expect(md).toContain("| P1 | Build master-detail view | [AGENT][LOCAL] | 🔲 |");
      expect(md).toContain("| P2 | Add voice call overlay | [AGENT][LOCAL] | 🔲 |");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the routing choice with the saved plan", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-plan-"));
    try {
      const res = appendStepsToBuildPlan(dir, "Routed", ["Do the first thing"], {
        preset: "auto",
        model: "gpt|x\n",
        disabledTiers: ["max"],
      });
      const md = readFileSync(res.file, "utf8");
      expect(md).toContain("Routing: mode auto · model gpt x · tiers off max");
      expect(routingLine({})).toBe("");
      expect(routingLine(undefined)).toBe("");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
