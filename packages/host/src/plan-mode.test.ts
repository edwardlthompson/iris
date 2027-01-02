import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendStepsToBuildPlan,
  changeSlug,
  countTasks,
  createChangeProposal,
  extractPlanSteps,
  listChangeProposals,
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
      // Rows are board list items, so the tally counts them (STR-03). A table row is not counted.
      expect(md).toMatch(
        /- 🔲 \[AGENT\]\[LOCAL\] \[P2\] \*\*PLAN-\d{4}-\d{2}-\d{2}-mobile-bots-1\*\* Build master-detail view/,
      );
      expect(md).toMatch(
        /- 🔲 \[AGENT\]\[LOCAL\] \[P2\] \*\*PLAN-\d{4}-\d{2}-\d{2}-mobile-bots-2\*\* Add voice call overlay/,
      );
      expect(md).not.toContain("| ID | Task | Owner | Status |");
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

describe("change proposals (STR-03)", () => {
  it("makes a URL-safe folder name from a title and rejects a title with no letters or digits", () => {
    expect(changeSlug("Mobile Bots!")).toBe("mobile-bots");
    expect(changeSlug("  Phone: voice (v2)  ")).toBe("phone-voice-v2");
    expect(changeSlug("x".repeat(60))).toHaveLength(40);
    expect(() => changeSlug("!!!")).toThrow(/letter or digit/);
    expect(() => changeSlug("")).toThrow(/letter or digit/);
  });

  it("writes proposal.md and tasks.md under docs/changes, one unchecked box per step", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-change-"));
    try {
      const res = createChangeProposal(
        dir,
        {
          title: "Voice replies",
          why: "Owners ask for spoken answers.",
          steps: ["Add the TTS route", "Add a test"],
        },
        new Date("2027-01-01T12:00:00Z"),
      );
      expect(res.slug).toBe("voice-replies");
      expect(res.dir).toBe(join(dir, "docs", "changes", "voice-replies"));
      const proposal = readFileSync(join(res.dir, "proposal.md"), "utf8");
      expect(proposal).toContain("# Voice replies");
      expect(proposal).toContain("Opened 2027-01-01.");
      expect(proposal).toContain("## Why\n\nOwners ask for spoken answers.");
      expect(proposal).toContain("## What changes");
      expect(proposal).toContain("## Impact");
      const tasks = readFileSync(join(res.dir, "tasks.md"), "utf8");
      expect(tasks).toContain("- [ ] Add the TTS route\n- [ ] Add a test");
      expect(countTasks(tasks)).toEqual({ total: 2, done: 0 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses to overwrite an existing proposal and leaves its files as they were", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-change-"));
    try {
      createChangeProposal(dir, { title: "Same name", steps: ["First"] });
      const tasksFile = join(dir, "docs", "changes", "same-name", "tasks.md");
      const before = readFileSync(tasksFile, "utf8");
      expect(() => createChangeProposal(dir, { title: "Same name", steps: ["Second"] })).toThrow(
        /already exists/,
      );
      expect(readFileSync(tasksFile, "utf8")).toBe(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("needs at least one task, and writes nothing when it has none", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-change-"));
    try {
      expect(() => createChangeProposal(dir, { title: "Empty", steps: ["  ", ""] })).toThrow(
        /at least one task/,
      );
      expect(existsSync(join(dir, "docs", "changes", "empty"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lists done and total tasks, and skips folders that are not proposals", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-change-"));
    try {
      createChangeProposal(dir, { title: "Alpha", steps: ["One", "Two", "Three"] });
      createChangeProposal(dir, { title: "Beta", steps: ["Only"] });
      const alphaTasks = join(dir, "docs", "changes", "alpha", "tasks.md");
      writeFileSync(
        alphaTasks,
        readFileSync(alphaTasks, "utf8")
          .replace("- [ ] One", "- [x] One")
          .replace("- [ ] Two", "- [X] Two"),
        "utf8",
      );
      mkdirSync(join(dir, "docs", "changes", "no-proposal"));
      mkdirSync(join(dir, "docs", "changes", "Bad Name"));
      expect(listChangeProposals(dir)).toEqual([
        { slug: "alpha", tasksTotal: 3, tasksDone: 2 },
        { slug: "beta", tasksTotal: 1, tasksDone: 0 },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lists nothing when the repo has no changes folder", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-change-"));
    try {
      expect(listChangeProposals(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("counts only checkbox lines as tasks", () => {
    expect(countTasks("- [ ] a\n- [x] b\n- [X] c\n- plain\n* [ ] d\n  - [ ]  \n")).toEqual({
      total: 4,
      done: 2,
    });
  });
});
