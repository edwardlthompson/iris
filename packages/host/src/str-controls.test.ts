import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { recordEvalRegression } from "./eval-regression.js";
import { startBackgroundSubagent } from "./pool-subagent-background.js";

// Every control here reads IRIS_HOME (checkpoints, eval history, eval baseline), so each test gets its own folder.
let home: string;
let previousHome: string | undefined;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-home-"));
  previousHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (previousHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = previousHome;
  rmSync(home, { recursive: true, force: true });
});

function sendSpy() {
  const messages: Array<Record<string, unknown>> = [];
  return { messages, send: (payload: Record<string, unknown>) => void messages.push(payload) };
}

function record(model: string, passed: boolean): void {
  recordEvalRegression({
    ts: Date.now(),
    suite: "s",
    taskId: "t",
    model,
    passed,
    tokens: 10,
    latencyMs: 5,
    costUsd: 0,
  });
}

describe("skill search control (STR-12)", () => {
  it("returns only the best matches from the skills the host can see", async () => {
    const s = sendSpy();
    const handled = await handleCodeExtraMessage(
      { type: "skill_search", query: "pdf report" },
      s.send,
      {
        root: home,
        skills: () => [
          { name: "pdf-export", description: "Export to PDF", path: "/a" },
          { name: "notes", description: "Keep notes", path: "/b" },
        ],
      },
    );
    expect(handled).toBe(true);
    expect(s.messages[0]).toEqual({
      type: "skill_search_result",
      query: "pdf report",
      matches: [{ name: "pdf-export", description: "Export to PDF" }],
    });
  });
});

describe("subagent status control (STR-06)", () => {
  it("lists a background subagent by its role, with counts", async () => {
    startBackgroundSubagent("status-probe-role", async () => "done");
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "subagent_status" }, s.send, { root: home });
    const res = s.messages[0] as {
      type: string;
      counts: { running: number; done: number; error: number };
      lines: string[];
    };
    expect(res.type).toBe("subagent_status_result");
    expect(res.lines.some((l) => l.includes("status-probe-role"))).toBe(true);
    expect(res.counts.running + res.counts.done + res.counts.error).toBeGreaterThanOrEqual(1);
  });
});

describe("rewind preview control (STR-05)", () => {
  it("reports when no checkpoint exists", async () => {
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "rewind_preview" }, s.send, { root: home });
    expect(s.messages[0]).toEqual({
      type: "rewind_preview_result",
      ok: false,
      error: "No checkpoint found for this repo.",
    });
  });

  it("lists what a rewind would change, and runs only a read-only git diff", async () => {
    writeFileSync(
      join(home, "checkpoints.json"),
      JSON.stringify([
        {
          id: "cp1",
          repo: home,
          ref: "refs/iris/checkpoints/cp1",
          clean: true,
          label: "before edit",
          at: 1,
        },
      ]),
      "utf8",
    );
    const calls: string[][] = [];
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "rewind_preview" }, s.send, {
      root: home,
      git: async (_repo: string, args: string[]) => {
        calls.push(args);
        return "M\tREADME.md\nD\told.ts\n";
      },
    });
    expect(calls).toEqual([["diff", "--name-status", "refs/iris/checkpoints/cp1", "--"]]);
    expect(s.messages[0]).toEqual({
      type: "rewind_preview_result",
      ok: true,
      checkpoint: { id: "cp1", label: "before edit", at: 1 },
      changes: [
        { status: "M", path: "README.md" },
        { status: "D", path: "old.ts" },
      ],
      total: 2,
    });
  });
});

describe("eval gate controls (STR-13)", () => {
  it("fails closed when no baseline is saved yet", async () => {
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "eval_gate" }, s.send, { root: home });
    expect(s.messages[0]).toMatchObject({ type: "eval_gate_result", ok: false });
  });

  it("will not save a baseline without confirm", async () => {
    record("m1", true);
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "eval_baseline_save" }, s.send, { root: home });
    expect(s.messages[0]).toMatchObject({ type: "eval_baseline_save_result", ok: false });
  });

  it("fails when a model drops below its saved baseline", async () => {
    record("m1", true);
    record("m1", true);
    let s = sendSpy();
    await handleCodeExtraMessage({ type: "eval_baseline_save", confirm: true }, s.send, {
      root: home,
    });
    expect(s.messages[0]).toMatchObject({ type: "eval_baseline_save_result", ok: true, models: 1 });

    // Two failures: the pass rate falls from 100% to 50%.
    record("m1", false);
    record("m1", false);
    s = sendSpy();
    await handleCodeExtraMessage({ type: "eval_gate" }, s.send, { root: home });
    expect(s.messages[0]).toMatchObject({
      type: "eval_gate_result",
      ok: false,
      regressions: [{ model: "m1", baseline: 100, current: 50 }],
    });
  });

  it("passes when the pass rate holds at the baseline", async () => {
    record("m2", true);
    const save = sendSpy();
    await handleCodeExtraMessage({ type: "eval_baseline_save", confirm: true }, save.send, {
      root: home,
    });
    record("m2", true);
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "eval_gate" }, s.send, { root: home });
    expect(s.messages[0]).toMatchObject({ type: "eval_gate_result", ok: true, regressions: [] });
  });

  it("fails closed, with a message, when the saved baseline is not readable", async () => {
    writeFileSync(join(home, "eval-baseline.json"), "{not json", "utf8");
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "eval_gate" }, s.send, { root: home });
    expect(s.messages[0]).toMatchObject({ type: "eval_gate_result", ok: false });
    expect(String(s.messages[0]?.error)).toContain("could not be read");
  });
});
