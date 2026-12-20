import { describe, expect, it } from "vitest";
import { unnamedControlFileReason } from "./pool-guard-control.js";

describe("unnamedControlFileReason", () => {
  it("refuses the build plan when the brief is about something else", () => {
    expect(
      unnamedControlFileReason("BUILD_PLAN.md", "Add the missing test for the vault parser."),
    ).toMatch(/control file/);
  });

  it("allows the build plan when the brief names it", () => {
    expect(
      unnamedControlFileReason("BUILD_PLAN.md", "Tick off row 4 in the build plan."),
    ).toBeNull();
    expect(
      unnamedControlFileReason("BUILD_PLAN.md", "Update BUILD_PLAN.md for Sprint 86."),
    ).toBeNull();
  });

  it("guards AGENTS.md and CLAUDE.md wherever they sit in the repo", () => {
    expect(unnamedControlFileReason("docs/AGENTS.md", "Fix the crash.")).not.toBeNull();
    expect(unnamedControlFileReason("CLAUDE.md", "Fix the crash.")).not.toBeNull();
    expect(
      unnamedControlFileReason("docs/AGENTS.md", "Update AGENTS.md with the new rule."),
    ).toBeNull();
  });

  it("allows ordinary files whatever the brief says", () => {
    expect(unnamedControlFileReason("src/App.kt", "Fix the crash.")).toBeNull();
    expect(unnamedControlFileReason("notes/build-plan-ideas.md", "Fix the crash.")).toBeNull();
  });
});
