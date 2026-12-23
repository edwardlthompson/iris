import { describe, expect, it } from "vitest";
import { climbHandoff, shouldClimb } from "./pool-climb-handoff.js";

describe("climbHandoff", () => {
  it("gives the next model the same request, the stop, and what the stopped attempt did", () => {
    const text = climbHandoff("Reorganize the build plan.", {
      label: "Ollama · qwen3.5:27b",
      stopReason: "max_steps",
      steps: ["read_file: BUILD_PLAN.md", "edit_file: Edited BUILD_PLAN.md (1 replacement)."],
    });
    expect(text.startsWith("Reorganize the build plan.")).toBe(true);
    expect(text).toContain("Ollama · qwen3.5:27b");
    expect(text).toContain("max_steps");
    expect(text).toContain("read_file: BUILD_PLAN.md");
    expect(text).toContain("Files it already changed stay changed");
  });

  it("does not stack handoffs: a second climb replaces the first", () => {
    const once = climbHandoff("Do X.", { label: "A", stopReason: "max_steps", steps: ["s1"] });
    const twice = climbHandoff(once, { label: "B", stopReason: "guardian_stop", steps: ["s2"] });
    expect(twice.match(/\[Handoff:/g)?.length).toBe(1);
    expect(twice).toContain("B");
    expect(twice).not.toContain("s1");
    expect(twice.startsWith("Do X.")).toBe(true);
  });

  it("keeps only the last steps, so a long failed attempt stays short", () => {
    const steps = Array.from({ length: 60 }, (_, i) => `read_file: file${i}.md`);
    const text = climbHandoff("Do X.", { label: "A", stopReason: "max_steps", steps });
    expect(text).toContain("file59.md");
    expect(text).not.toContain("file0.md");
    expect(text.length).toBeLessThan(1200);
  });
});

describe("shouldClimb", () => {
  it("does not climb on a finished reply that begins with 'Stopped:'", () => {
    expect(
      shouldClimb({ stopReason: "end_turn", text: "Stopped: the server was already running." }),
    ).toBe(false);
  });

  it("does not climb on a finished reply that begins with the step-limit wording", () => {
    expect(
      shouldClimb({ stopReason: "end_turn", text: "Reached the 24-step limit in my notes." }),
    ).toBe(false);
  });

  it("climbs on the stop reasons the pool runtime and the timeout path set", () => {
    for (const stopReason of ["max_steps", "guardian_stop", "timeout"]) {
      expect(shouldClimb({ stopReason, text: "" })).toBe(true);
    }
  });

  it("does not climb on a cancel, a hook block, a held turn, or a finished turn", () => {
    for (const stopReason of ["cancelled", "hook_blocked", "held", "end_turn"]) {
      expect(shouldClimb({ stopReason, text: "Stopped." })).toBe(false);
    }
  });
});
