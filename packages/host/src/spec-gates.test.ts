import { describe, expect, it } from "vitest";
import {
  approveStage,
  checkSpecInput,
  checkTasks,
  editSpec,
  isSpecSlug,
  newSpec,
  nextStage,
  renderStage,
  specTaskId,
  tasksToBoardRows,
  type Spec,
  type SpecTask,
} from "./spec-gates.js";

const task = (title = "Add the banner", scope = "packages/host/src/banner.ts"): SpecTask => ({
  title,
  scope,
  acceptance: ["banner shows on the home screen", "banner hides after dismiss"],
});

function filled(): Spec {
  const s = newSpec({ slug: "banner-notice", title: "Banner notice" }, 1);
  return { ...s, requirements: "Show a notice.", design: "One component.", tasks: [task()] };
}

describe("slugs and input", () => {
  it("accepts lowercase slugs and refuses anything that could leave the folder", () => {
    expect(isSpecSlug("banner-1")).toBe(true);
    for (const bad of ["", "Banner", "../x", "a.b", "a/b", "-lead", "a".repeat(61)]) {
      expect(isSpecSlug(bad)).toBe(false);
    }
  });

  it("checks the title length and the slug together", () => {
    expect(checkSpecInput({ slug: "ok-slug", title: "Fine" })).toBeNull();
    expect(checkSpecInput({ slug: "ok-slug", title: "  " })).toMatch(/title/);
    expect(checkSpecInput({ slug: "ok-slug", title: "x".repeat(121) })).toMatch(/title/);
    expect(checkSpecInput({ slug: "Bad", title: "Fine" })).toMatch(/slug/);
  });

  it("newSpec throws on bad input rather than making a spec", () => {
    expect(() => newSpec({ slug: "../x", title: "t" }, 0)).toThrow(/slug/);
  });
});

describe("task checks", () => {
  it("needs one to thirty tasks", () => {
    expect(checkTasks([])).toMatch(/1 to 30/);
    expect(checkTasks(Array.from({ length: 31 }, () => task()))).toMatch(/1 to 30/);
    expect(checkTasks([task()])).toBeNull();
  });

  it("needs one line titles, a plain scope and one to five acceptance lines", () => {
    expect(checkTasks([task("two\nlines")])).toMatch(/one-line title/);
    expect(checkTasks([task("a | b")])).toMatch(/one-line title/);
    expect(checkTasks([task("ok", "bad;scope")])).toMatch(/scope/);
    expect(checkTasks([{ ...task(), acceptance: [] }])).toMatch(/acceptance/);
    expect(checkTasks([{ ...task(), acceptance: ["a", "b", "c", "d", "e", "f"] }])).toMatch(
      /acceptance/,
    );
  });
});

describe("editing clears the approvals after a changed stage", () => {
  it("a changed requirements stage clears all three approvals", () => {
    let s = filled();
    s = approveStage(s, "requirements", 2).spec;
    s = approveStage(s, "design", 3).spec;
    s = approveStage(s, "tasks", 4).spec;
    const out = editSpec(s, { requirements: "Show a different notice." }, 5).spec;
    expect(out.approved).toEqual({});
  });

  it("a changed design stage clears design and tasks, but keeps requirements", () => {
    let s = filled();
    s = approveStage(s, "requirements", 2).spec;
    s = approveStage(s, "design", 3).spec;
    s = approveStage(s, "tasks", 4).spec;
    const out = editSpec(s, { design: "Two components." }, 5).spec;
    expect(out.approved).toEqual({ requirements: 2 });
  });

  it("a changed task list clears only the tasks approval", () => {
    let s = filled();
    s = approveStage(s, "requirements", 2).spec;
    s = approveStage(s, "design", 3).spec;
    s = approveStage(s, "tasks", 4).spec;
    const out = editSpec(s, { tasks: [task("Another")] }, 5).spec;
    expect(out.approved).toEqual({ requirements: 2, design: 3 });
  });

  it("an edit that changes nothing keeps every approval", () => {
    let s = filled();
    s = approveStage(s, "requirements", 2).spec;
    const out = editSpec(s, { requirements: s.requirements, tasks: s.tasks }, 9).spec;
    expect(out.approved).toEqual({ requirements: 2 });
  });

  it("refuses an over-long stage and an invalid task list, and keeps the spec as it was", () => {
    const s = filled();
    expect(editSpec(s, { design: "x".repeat(8001) }, 2).error).toMatch(/8000/);
    const bad = editSpec(s, { tasks: [] }, 2);
    expect(bad.error).toMatch(/1 to 30/);
    expect(bad.spec).toBe(s);
  });
});

describe("approving in order", () => {
  it("walks requirements, design, tasks, then says nothing is left", () => {
    let s = filled();
    expect(nextStage(s)).toBe("requirements");
    s = approveStage(s, "requirements", 2).spec;
    expect(nextStage(s)).toBe("design");
    s = approveStage(s, "design", 3).spec;
    expect(nextStage(s)).toBe("tasks");
    s = approveStage(s, "tasks", 4).spec;
    expect(nextStage(s)).toBeNull();
    expect(approveStage(s, "tasks", 5).error).toMatch(/already approved/);
  });

  it("refuses a stage out of order, and names the one to approve first", () => {
    const res = approveStage(filled(), "tasks", 2);
    expect(res.error).toBe("Approve requirements first, then tasks.");
  });

  it("refuses an empty stage", () => {
    const s = { ...filled(), requirements: "   " };
    expect(approveStage(s, "requirements", 2).error).toMatch(/no content/);
    expect(approveStage({ ...filled(), tasks: [] }, "tasks", 2).error).toBeDefined();
  });
});

describe("rendering and board rows", () => {
  it("renders each stage under its own heading, with checkboxes on the tasks", () => {
    const s = filled();
    expect(renderStage(s, "requirements")).toContain("# Requirements: Banner notice");
    expect(renderStage(s, "design")).toContain("# Design: Banner notice");
    const tasks = renderStage(s, "tasks");
    expect(tasks).toContain("1. Add the banner");
    expect(tasks).toContain("   - [ ] banner hides after dismiss");
  });

  it("writes one list row per task in the counted form, with a stable id", () => {
    const rows = tasksToBoardRows({ ...filled(), tasks: [task(), task("Second")] });
    expect(specTaskId("banner-notice", 2)).toBe("SPEC-banner-notice-2");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(
      /^- 🔲 \[AGENT\]\[LOCAL\] \[P2\] \*\*SPEC-banner-notice-1\*\* Add the banner\./,
    );
    expect(rows[0]).toContain(
      "Acceptance: banner shows on the home screen; banner hides after dismiss",
    );
    expect(rows[0]).toContain("— scope: packages/host/src/banner.ts");
  });
});
