import { describe, expect, it } from "vitest";
import {
  buildCiFixPrompt,
  initialCiLoop,
  nextCiLoop,
  parseCiFailure,
  type CiLoopInput,
} from "./ci-follow-through.js";

const failure = (runId: number): CiLoopInput => ({
  kind: "ci_failure",
  runId,
  branch: "main",
  title: `CI ${runId}`,
  url: `https://example.test/runs/${runId}`,
});

describe("nextCiLoop: fixing failing runs", () => {
  it("starts attempt one on the first failure, with the run named in the prompt", () => {
    const { state, action } = nextCiLoop(initialCiLoop(), failure(9), 3);
    expect(state).toMatchObject({ status: "watching", attempts: 1, runId: 9 });
    expect(action.kind).toBe("fix");
    if (action.kind === "fix") {
      expect(action.attempt).toBe(1);
      expect(action.prompt).toContain("run 9");
      expect(action.prompt).toContain("Fix attempt 1 of 3");
    }
  });

  it("does not act twice on the same run", () => {
    const first = nextCiLoop(initialCiLoop(), failure(9), 3).state;
    const again = nextCiLoop(first, failure(9), 3);
    expect(again.action).toEqual({ kind: "none" });
    expect(again.state).toEqual(first);
  });

  it("gives up after the cap, and says so once", () => {
    let state = initialCiLoop();
    for (const id of [1, 2]) state = nextCiLoop(state, failure(id), 2).state;
    const out = nextCiLoop(state, failure(3), 2);
    expect(out.state.status).toBe("stopped");
    expect(out.action).toEqual({
      kind: "give_up",
      note: "2 fix attempts used, and CI still fails on run 3.",
    });
  });
});

describe("nextCiLoop: green runs and the owner", () => {
  it("resets the count at a green run, so the next failure starts again", () => {
    let state = nextCiLoop(initialCiLoop(), failure(1), 1).state;
    state = nextCiLoop(state, { kind: "ci_success", runId: 2 }, 1).state;
    expect(state).toMatchObject({ status: "green", attempts: 0 });
    const next = nextCiLoop(state, failure(3), 1);
    expect(next.action.kind).toBe("fix");
    expect(next.state.attempts).toBe(1);
  });

  it("stops for good when the owner stops it, and ignores later failures", () => {
    const stopped = nextCiLoop(initialCiLoop(), { kind: "owner_stopped" }, 3).state;
    expect(stopped.status).toBe("stopped");
    expect(nextCiLoop(stopped, failure(5), 3).action).toEqual({ kind: "none" });
  });
});

describe("buildCiFixPrompt", () => {
  it("forbids merges, force-pushes and CI setting changes, and asks the owner to approve pushes", () => {
    const prompt = buildCiFixPrompt({ runId: 4, branch: "main", title: "ci", url: "u" }, 2, 3);
    expect(prompt).toContain("Fix attempt 2 of 3");
    expect(prompt).toContain("Never merge, never force-push");
    expect(prompt).toContain("The owner approves each push.");
  });
});

describe("parseCiFailure", () => {
  it("reads the run, branch, title and link from the event text", () => {
    expect(
      parseCiFailure("ci_failure run 9 failed on feature/x: CI 9 https://example.test/runs/9"),
    ).toEqual({
      runId: 9,
      branch: "feature/x",
      title: "CI 9",
      url: "https://example.test/runs/9",
    });
  });

  it("reads a run with an empty title", () => {
    expect(
      parseCiFailure("ci_failure run 12 failed on main:  https://example.test/runs/12"),
    ).toMatchObject({
      runId: 12,
      title: "",
    });
  });

  it("returns null for text with no run number", () => {
    expect(parseCiFailure("CI broke somewhere")).toBeNull();
  });
});
