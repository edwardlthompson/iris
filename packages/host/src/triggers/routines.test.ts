import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { GithubItem, GithubOutcome, PollResult } from "../github-connector.js";
import {
  GITHUB_POLL_MS,
  addRunRecord,
  checkRoutineInput,
  listRoutines,
  newTickState,
  saveRoutine,
  tickRoutines,
  type Routine,
  type RoutineInput,
  type TickDeps,
} from "./routines.js";
import { RunLimiter } from "./limits.js";

const MINUTE = 60_000;

function routine(over: Partial<Routine> = {}): Routine {
  return {
    id: "r1",
    botId: "b1",
    name: "Check",
    trigger: { kind: "watch", url: "https://example.com/" },
    prompt: "Summarize the change",
    enabled: true,
    createdAt: 0,
    runs: [],
    ...over,
  };
}

function deps(over: Partial<TickDeps> = {}): TickDeps {
  return {
    judge: async () => true,
    runMain: vi.fn(async () => ({ ok: true, text: "did it" })),
    fetchText: vi.fn(async () => "page"),
    limiter: new RunLimiter(),
    ...over,
  };
}

function lastRun(list: Routine[]) {
  const runs = list[0]?.runs ?? [];
  return runs[runs.length - 1];
}

const validInput = (over: Partial<RoutineInput> = {}): RoutineInput => ({
  botId: "bot-a",
  name: "Morning check",
  prompt: "Summarize",
  trigger: { kind: "schedule", cron: "0 7 * * *" },
  ...over,
});

function withHome<T>(fn: () => T): T {
  const dir = mkdtempSync(join(tmpdir(), "iris-routines-"));
  const before = process.env.IRIS_HOME;
  process.env.IRIS_HOME = dir;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = before;
  }
}

describe("routine input", () => {
  it("accepts a valid routine and names the problem with an invalid one", () => {
    expect(checkRoutineInput(validInput())).toBeNull();
    expect(
      checkRoutineInput(validInput({ trigger: { kind: "schedule", cron: "0 7 * *" } })),
    ).toMatch(/cron/);
    expect(
      checkRoutineInput(validInput({ trigger: { kind: "watch", url: "http://192.168.0.1/" } })),
    ).toMatch(/private/);
    expect(
      checkRoutineInput(
        validInput({
          trigger: { kind: "github", filter: "release" } as unknown as RoutineInput["trigger"],
        }),
      ),
    ).toMatch(/filter/);
    expect(checkRoutineInput(validInput({ name: "   " }))).toMatch(/name/);
  });
});

describe("routine store", () => {
  it("allows 50 routines for one bot, refuses the 51st, and leaves other bots alone", () => {
    withHome(() => {
      for (let i = 0; i < 50; i += 1) saveRoutine(validInput({ name: `Routine ${i}` }));
      expect(() => saveRoutine(validInput({ name: "Too many" }))).toThrow(/50/);
      expect(() => saveRoutine(validInput({ botId: "bot-b" }))).not.toThrow();
      expect(listRoutines()).toHaveLength(51);
    });
  });

  it("keeps the id and creation time when a routine is edited", () => {
    withHome(() => {
      const made = saveRoutine(validInput(), 1000);
      const edited = saveRoutine({ ...validInput({ name: "Renamed" }), id: made.id }, 9000);
      expect(edited.id).toBe(made.id);
      expect(edited.createdAt).toBe(1000);
      expect(listRoutines()).toHaveLength(1);
    });
  });
});

describe("addRunRecord", () => {
  it("keeps only the last 20 run records of a routine", () => {
    let r = routine();
    for (let i = 0; i < 25; i += 1) {
      r = addRunRecord(r, { at: i, trigger: "manual", outcome: "ran", detail: String(i) });
    }
    expect(r.runs).toHaveLength(20);
    expect(r.runs[0]?.at).toBe(5);
  });
});

describe("tickRoutines: watched pages", () => {
  it("baselines a page, checks it at most every 15 minutes, and fires once when it changes", async () => {
    let page = "v1";
    const fetchText = vi.fn(async () => page);
    const main = vi.fn(async () => ({ ok: true, text: "summary" }));
    const d = deps({ fetchText, runMain: main });
    const state = newTickState();

    let list = await tickRoutines([routine()], 0, d, state);
    expect(main).not.toHaveBeenCalled();

    list = await tickRoutines(list, 5 * MINUTE, d, state);
    expect(fetchText).toHaveBeenCalledTimes(1);

    page = "v2";
    list = await tickRoutines(list, 15 * MINUTE, d, state);
    expect(main).toHaveBeenCalledTimes(1);
    expect(lastRun(list)).toMatchObject({ trigger: "watch", outcome: "ran" });
  });
});

describe("tickRoutines: judgment", () => {
  it("makes no main call when the judgment says no, and records why", async () => {
    const main = vi.fn(async () => ({ ok: true, text: "x" }));
    const d = deps({ judge: async () => false, runMain: main });
    const r = routine({ trigger: { kind: "schedule", cron: "* * * * *" }, rule: "only if urgent" });
    const list = await tickRoutines([r], 0, d, newTickState());
    expect(main).not.toHaveBeenCalled();
    expect(lastRun(list)).toMatchObject({ trigger: "schedule", outcome: "judged_no" });
  });
});

describe("tickRoutines: GitHub events", () => {
  it("treats the first poll as a baseline, then fires once for new items and polls no more often than every 5 minutes", async () => {
    let items: GithubItem[] = [];
    const pollGithub = vi.fn(async (): Promise<GithubOutcome<PollResult>> => ({
      status: "done",
      value: { items, checks: [] },
    }));
    const main = vi.fn(async () => ({ ok: true, text: "ok" }));
    const d = deps({ pollGithub, runMain: main });
    const state = newTickState();
    const r = routine({ id: "g1", trigger: { kind: "github", filter: "pr" } });

    let list = await tickRoutines([r], 0, d, state);
    expect(main).not.toHaveBeenCalled();

    items = [
      {
        kind: "pr",
        repo: "o/r",
        number: 12,
        title: "Add routines",
        url: "https://github.com/o/r/pull/12",
        updatedAt: "2026-12-05T12:00:00Z",
      },
    ];
    list = await tickRoutines(list, MINUTE, d, state);
    expect(pollGithub).toHaveBeenCalledTimes(1);

    list = await tickRoutines(list, GITHUB_POLL_MS, d, state);
    expect(pollGithub).toHaveBeenCalledTimes(2);
    expect(main).toHaveBeenCalledTimes(1);
    expect(lastRun(list)).toMatchObject({ trigger: "github", outcome: "ran" });
  });
});

describe("tickRoutines: limits", () => {
  it("runs a scheduled routine at most once in five minutes, and records the skipped minute as limited", async () => {
    const main = vi.fn(async () => ({ ok: true, text: "ok" }));
    const d = deps({ runMain: main });
    const state = newTickState();
    const r = routine({ trigger: { kind: "schedule", cron: "* * * * *" } });

    let list = await tickRoutines([r], 0, d, state);
    list = await tickRoutines(list, MINUTE, d, state);
    expect(main).toHaveBeenCalledTimes(1);
    expect(lastRun(list)).toMatchObject({ trigger: "schedule", outcome: "limited" });

    list = await tickRoutines(list, 5 * MINUTE, d, state);
    expect(main).toHaveBeenCalledTimes(2);
  });
});
