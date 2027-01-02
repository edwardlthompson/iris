import { describe, expect, it } from "vitest";
import type { RepoCheckpoint } from "./checkpoints.js";
import { EVAL_GATE_TOLERANCE, evalPassRateGate } from "./eval-gate.js";
import type { EvalModelSummary } from "./eval-regression.js";
import type { BackgroundSubagent } from "./pool-subagent-background.js";
import { parseNameStatus, previewRewindFor, REWIND_PREVIEW_CAP } from "./rewind-preview.js";
import { subagentStatusView } from "./subagent-status.js";

const sub = (
  id: string,
  status: BackgroundSubagent["status"],
  startedAt: number,
  endedAt: number | null,
): BackgroundSubagent => ({
  id,
  role: `role-${id}`,
  status,
  output: "",
  startedAt,
  endedAt,
});

describe("subagentStatusView (STR-06)", () => {
  it("counts each state and lists the running children first, newest first", () => {
    const view = subagentStatusView(
      [
        sub("a", "done", 0, 5_000),
        sub("b", "running", 10_000, null),
        sub("c", "running", 20_000, null),
        sub("d", "error", 1_000, 2_000),
      ],
      30_000,
    );
    expect(view.counts).toEqual({ running: 2, done: 1, error: 1 });
    expect(view.lines[0]).toBe("running · role-c · 10s · c");
    expect(view.lines[1]).toBe("running · role-b · 20s · b");
    expect(view.lines).toHaveLength(4);
  });

  it("shows zero seconds, never a negative time, for a child that ended before it started", () => {
    expect(subagentStatusView([sub("x", "done", 5_000, 1_000)], 9_000).lines[0]).toContain("0s");
  });
});

describe("evalPassRateGate (STR-13)", () => {
  // passRate is a percentage from 0 to 100, as summarizeEvalRegressions returns it.
  const summary = (model: string, passRate: number): EvalModelSummary => ({
    model,
    runs: 10,
    passRate,
    avgTokens: 0,
    avgLatencyMs: 0,
    avgCostUsd: 0,
  });

  it("fails a model whose pass rate dropped by more than the tolerance", () => {
    const res = evalPassRateGate(
      [summary("m1", 80), summary("m2", 95)],
      [summary("m1", 90), summary("m2", 95)],
    );
    expect(res.ok).toBe(false);
    expect(res.regressions).toEqual([{ model: "m1", baseline: 90, current: 80, drop: 10 }]);
  });

  it("passes a drop within the tolerance, and reports a model with no baseline as new", () => {
    const res = evalPassRateGate(
      [summary("m1", 90 - EVAL_GATE_TOLERANCE / 2), summary("fresh", 50)],
      [summary("m1", 90)],
    );
    expect(res.ok).toBe(true);
    expect(res.newModels).toEqual(["fresh"]);
    expect(res.checked).toBe(2);
  });

  it("does not count a drop equal to the tolerance as a regression", () => {
    expect(
      evalPassRateGate([summary("m1", 90 - EVAL_GATE_TOLERANCE)], [summary("m1", 90)]).ok,
    ).toBe(true);
  });

  it("does not count a rise as a regression", () => {
    expect(evalPassRateGate([summary("m1", 100)], [summary("m1", 50)]).ok).toBe(true);
  });
});

describe("parseNameStatus and previewRewindFor (STR-05)", () => {
  const cp: RepoCheckpoint = {
    id: "c1",
    repo: "C:/repo",
    ref: "refs/iris/checkpoints/c1/base",
    clean: true,
    label: "x",
    at: 0,
  };

  it("reads modified, added, deleted and renamed paths, keeping the new path of a rename", () => {
    const text = "M\tsrc/a.ts\nA\tsrc/b.ts\nD\tsrc/c.ts\nR100\told.ts\tnew.ts\n\n";
    expect(parseNameStatus(text)).toEqual([
      { status: "M", path: "src/a.ts" },
      { status: "A", path: "src/b.ts" },
      { status: "D", path: "src/c.ts" },
      { status: "R", path: "new.ts" },
    ]);
  });

  it("asks git for the diff against the checkpoint ref", async () => {
    const calls: string[][] = [];
    const res = await previewRewindFor(cp, async (root, args) => {
      calls.push([root, ...args]);
      return "M\tREADME.md\n";
    });
    expect(calls[0]).toEqual([
      "C:/repo",
      "diff",
      "--name-status",
      "refs/iris/checkpoints/c1/base",
      "--",
    ]);
    expect(res).toEqual({ ok: true, changes: [{ status: "M", path: "README.md" }], total: 1 });
  });

  it("reports a git failure without throwing", async () => {
    const failed = await previewRewindFor(cp, async () => {
      throw new Error("not a git repo");
    });
    expect(failed).toEqual({ ok: false, error: "not a git repo" });
  });

  it("caps the listed files and still reports the total", async () => {
    const many = Array.from({ length: REWIND_PREVIEW_CAP + 50 }, (_, i) => `M\tfile-${i}.ts`).join(
      "\n",
    );
    const res = await previewRewindFor(cp, async () => many);
    expect(res).toMatchObject({ ok: true, total: REWIND_PREVIEW_CAP + 50 });
    if (res.ok) expect(res.changes).toHaveLength(REWIND_PREVIEW_CAP);
  });
});
