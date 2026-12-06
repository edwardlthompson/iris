import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { RoutineRunner } from "./routine-runner.js";
import { listRoutines, saveRoutine } from "./routines.js";

const everyMinute = { kind: "schedule" as const, cron: "* * * * *" };

async function withHome<T>(fn: () => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "iris-runner-"));
  const before = process.env.IRIS_HOME;
  process.env.IRIS_HOME = dir;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = before;
  }
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Lets queued work run to its next await. */
const flush = () => new Promise<void>((r) => setTimeout(r, 5));

describe("RoutineRunner", () => {
  it("runs a due routine on a tick, saves the run, and reports it", async () => {
    await withHome(async () => {
      const made = saveRoutine({
        botId: "bot-a",
        name: "Every minute",
        prompt: "Say hi",
        trigger: everyMinute,
      });
      const onRun = vi.fn();
      const runMain = vi.fn(async () => ({ ok: true, text: "hi" }));
      const runner = new RoutineRunner(
        { judge: async () => true, runMain, fetchText: async () => "", onRun },
        () => 0,
      );
      await runner.tick();
      const saved = listRoutines().find((r) => r.id === made.id);
      expect(saved?.runs[saved.runs.length - 1]).toMatchObject({
        trigger: "schedule",
        outcome: "ran",
        detail: "hi",
      });
      expect(runMain).toHaveBeenCalledTimes(1);
      expect(onRun).toHaveBeenCalledTimes(1);
    });
  });

  it("runs one routine now even when it is not due, and saves the result", async () => {
    await withHome(async () => {
      const made = saveRoutine({
        botId: "bot-a",
        name: "Watch",
        prompt: "Check",
        trigger: { kind: "watch", url: "https://example.com/" },
      });
      const runMain = vi.fn(async () => ({ ok: true, text: "done" }));
      const runner = new RoutineRunner(
        { judge: async () => true, runMain, fetchText: async () => "page" },
        () => 0,
      );
      const after = await runner.runNow(made.id);
      expect(after?.runs[after.runs.length - 1]).toMatchObject({
        trigger: "manual",
        outcome: "ran",
      });
      expect(runMain).toHaveBeenCalledTimes(1);
      await expect(runner.runNow("missing")).resolves.toBeUndefined();
    });
  });

  it("never overlaps two passes: a run now waits for the tick in progress", async () => {
    await withHome(async () => {
      const made = saveRoutine({
        botId: "bot-a",
        name: "Every minute",
        prompt: "Say hi",
        trigger: everyMinute,
      });
      const gate = deferred<void>();
      const runMain = vi.fn(async () => {
        await gate.promise;
        return { ok: true, text: "hi" };
      });
      const runner = new RoutineRunner(
        { judge: async () => true, runMain, fetchText: async () => "" },
        () => 0,
      );
      const tick = runner.tick();
      const manual = runner.runNow(made.id);
      await flush();
      expect(runMain).toHaveBeenCalledTimes(1);
      gate.resolve();
      await tick;
      await manual;
      expect(runMain).toHaveBeenCalledTimes(2);
    });
  });

  it("keeps an edit made while a pass runs, and adds only the run record", async () => {
    await withHome(async () => {
      const made = saveRoutine({
        botId: "bot-a",
        name: "Old name",
        prompt: "Say hi",
        trigger: everyMinute,
      });
      const gate = deferred<void>();
      const runner = new RoutineRunner(
        {
          judge: async () => true,
          runMain: async () => {
            await gate.promise;
            return { ok: true, text: "hi" };
          },
          fetchText: async () => "",
        },
        () => 0,
      );
      const tick = runner.tick();
      await flush();
      saveRoutine({
        id: made.id,
        botId: "bot-a",
        name: "New name",
        prompt: "Say hi",
        trigger: everyMinute,
      });
      gate.resolve();
      await tick;
      const saved = listRoutines().find((r) => r.id === made.id);
      expect(saved?.name).toBe("New name");
      expect(saved?.runs).toHaveLength(1);
    });
  });
});
