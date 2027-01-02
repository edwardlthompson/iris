import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { RunLimiter } from "./limits.js";
import { newTickState, tickRoutines, type Routine, type TickDeps } from "./routines.js";
import { drainRoutineEvents, pushRoutineEvent } from "./webhook-server.js";

const REPO = resolve("loop-repo");

function loopRoutine(maxAttempts: number): Routine {
  return {
    id: "loop1",
    botId: "b1",
    name: "Fix CI",
    trigger: { kind: "git", event: "ci_failure", repo: REPO, followThrough: { maxAttempts } },
    prompt: "Fix the failing CI",
    enabled: true,
    createdAt: 0,
    runs: [],
  };
}

function deps(runMain: TickDeps["runMain"]): TickDeps {
  return { judge: async () => true, runMain, fetchText: async () => "", limiter: new RunLimiter() };
}

function failed(id: number, repo = REPO): void {
  pushRoutineEvent(
    "git",
    `ci_failure run ${id} failed on main: CI ${id} https://example.test/runs/${id}`,
    {
      tag: repo,
      event: "ci_failure",
    },
  );
}

function succeeded(id: number): void {
  pushRoutineEvent(
    "git",
    `ci_success run ${id} passed on main: CI ${id} https://example.test/runs/${id}`,
    {
      tag: REPO,
      event: "ci_success",
    },
  );
}

describe("CI follow-through routine", () => {
  it("starts one fix turn for a failing run, and keeps the owner's prompt", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "fixed" }),
    );
    failed(9);
    const list = await tickRoutines([loopRoutine(3)], 1000, deps(runMain), newTickState());
    expect(runMain).toHaveBeenCalledTimes(1);
    const sent = runMain.mock.calls[0]?.[0];
    expect(sent?.prompt).toContain("run 9");
    expect(sent?.prompt).toContain("Fix attempt 1 of 3");
    expect(list[0]?.prompt).toBe("Fix the failing CI");
    expect(list[0]?.ciLoop).toMatchObject({ status: "watching", attempts: 1, runId: 9 });
  });

  it("does not fix the same run twice, and counts the next failure as attempt two", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "fixed" }),
    );
    failed(9);
    let list = await tickRoutines([loopRoutine(3)], 1000, deps(runMain), newTickState());
    list = await tickRoutines(list, 2000, deps(runMain), newTickState());
    expect(runMain).toHaveBeenCalledTimes(1);
    failed(10);
    await tickRoutines(list, 3000, deps(runMain), newTickState());
    expect(runMain).toHaveBeenCalledTimes(2);
    expect(runMain.mock.calls[1]?.[0].prompt).toContain("Fix attempt 2 of 3");
  });

  it("stops at the cap and records why in its run log", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "fixed" }),
    );
    failed(20);
    let list = await tickRoutines([loopRoutine(1)], 1000, deps(runMain), newTickState());
    failed(21);
    list = await tickRoutines(list, 2000, deps(runMain), newTickState());
    expect(runMain).toHaveBeenCalledTimes(1);
    expect(list[0]?.ciLoop?.status).toBe("stopped");
    expect(list[0]?.runs.at(-1)).toMatchObject({
      trigger: "git",
      outcome: "error",
      detail: "1 fix attempts used, and CI still fails on run 21.",
    });
  });

  it("a green run resets the count, so the next failure is attempt one again", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "fixed" }),
    );
    failed(30);
    let list = await tickRoutines([loopRoutine(1)], 1000, deps(runMain), newTickState());
    succeeded(31);
    list = await tickRoutines(list, 2000, deps(runMain), newTickState());
    expect(list[0]?.ciLoop).toMatchObject({ status: "green", attempts: 0 });
    failed(32);
    list = await tickRoutines(list, 3000, deps(runMain), newTickState());
    expect(runMain).toHaveBeenCalledTimes(2);
    expect(runMain.mock.calls[1]?.[0].prompt).toContain("Fix attempt 1 of 1");
  });

  it("acts only on the newest event when several arrive in one pass", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "fixed" }),
    );
    failed(40);
    succeeded(41);
    const list = await tickRoutines([loopRoutine(3)], 1000, deps(runMain), newTickState());
    expect(runMain).not.toHaveBeenCalled();
    expect(list[0]?.ciLoop?.status).toBe("green");
  });

  it("ignores a failure from another folder", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "fixed" }),
    );
    failed(50, resolve("elsewhere"));
    await tickRoutines([loopRoutine(3)], 1000, deps(runMain), newTickState());
    expect(runMain).not.toHaveBeenCalled();
  });
});
