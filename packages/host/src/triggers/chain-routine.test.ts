import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunLimiter } from "./limits.js";
import {
  checkRoutineInput,
  newTickState,
  tickRoutines,
  type Routine,
  type TickDeps,
} from "./routines.js";

// Run records write producer events into IRIS_HOME, so each test gets its own folder.
let home: string;
let previousHome: string | undefined;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-chain-"));
  previousHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (previousHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = previousHome;
  rmSync(home, { recursive: true, force: true });
});

const NOW = Date.UTC(2027, 0, 1, 7, 0);

/** The upstream routine is scheduled every minute, so it runs on the first tick. */
function upstream(over: Partial<Routine> = {}): Routine {
  return {
    id: "up",
    botId: "b1",
    name: "Upstream",
    trigger: { kind: "schedule", cron: "* * * * *" },
    prompt: "Watch the thing",
    enabled: true,
    createdAt: 0,
    runs: [],
    ...over,
  };
}

function chained(id: string, from: string, over: Partial<Routine> = {}): Routine {
  return {
    id,
    botId: "b1",
    name: `Down ${id}`,
    trigger: { kind: "chain", routineId: from },
    prompt: "Act on it",
    enabled: true,
    createdAt: 0,
    runs: [],
    ...over,
  };
}

function deps(over: Partial<TickDeps> = {}) {
  const runMain = vi.fn<
    (routine: Routine, context: string) => Promise<{ ok: boolean; text: string }>
  >(async () => ({ ok: true, text: "did it" }));
  const base: TickDeps = {
    judge: async () => true,
    runMain,
    fetchText: vi.fn(async () => "page"),
    limiter: new RunLimiter(),
    ...over,
  };
  return { deps: base, runMain };
}

function runsOf(list: Routine[], id: string) {
  return list.find((r) => r.id === id)?.runs ?? [];
}

describe("chained routines (STR-07)", () => {
  it("runs the chained routine once, after the upstream run ends with ran", async () => {
    const { deps: d, runMain } = deps();
    const out = await tickRoutines([upstream(), chained("down", "up")], NOW, d, newTickState());
    const runs = runsOf(out, "down");
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ trigger: "chain", outcome: "ran" });
    // The chained turn is told which routine finished, and what it said.
    expect(runMain.mock.calls.map((c) => String(c[1]))).toContain(
      'Routine "Upstream" finished: did it',
    );
  });

  it("does not run the chained routine when the upstream judgment says no", async () => {
    const { deps: d } = deps({ judge: async () => false });
    const out = await tickRoutines(
      [upstream({ rule: "Only when something changed" }), chained("down", "up")],
      NOW,
      d,
      newTickState(),
    );
    expect(runsOf(out, "up")[0]).toMatchObject({ outcome: "judged_no" });
    expect(runsOf(out, "down")).toHaveLength(0);
  });

  it("does not start a second chain from a chained run", async () => {
    const { deps: d, runMain } = deps();
    const out = await tickRoutines(
      [upstream(), chained("mid", "up"), chained("end", "mid")],
      NOW,
      d,
      newTickState(),
    );
    expect(runsOf(out, "mid")).toHaveLength(1);
    expect(runsOf(out, "end")).toHaveLength(0);
    expect(runMain).toHaveBeenCalledTimes(2);
  });

  it("never runs a routine that names itself", async () => {
    const { deps: d } = deps();
    const out = await tickRoutines([upstream(), chained("loop", "loop")], NOW, d, newTickState());
    expect(runsOf(out, "loop")).toHaveLength(0);
  });

  it("does not run a disabled chained routine", async () => {
    const { deps: d } = deps();
    const out = await tickRoutines(
      [upstream(), chained("down", "up", { enabled: false })],
      NOW,
      d,
      newTickState(),
    );
    expect(runsOf(out, "down")).toHaveLength(0);
  });

  it("does nothing when the upstream routine is disabled", async () => {
    const { deps: d } = deps();
    const out = await tickRoutines(
      [upstream({ enabled: false }), chained("down", "up")],
      NOW,
      d,
      newTickState(),
    );
    expect(runsOf(out, "down")).toHaveLength(0);
  });

  it("refuses a chain whose id is not id-shaped, and accepts a real routine id", () => {
    const base = { botId: "bot-a", name: "Follow up", prompt: "Act" };
    expect(
      checkRoutineInput({ ...base, trigger: { kind: "chain", routineId: "a1b2c3d4" } }),
    ).toBeNull();
    expect(
      checkRoutineInput({ ...base, trigger: { kind: "chain", routineId: "bad id; rm" } }),
    ).toContain("chain needs");
    expect(
      checkRoutineInput({ ...base, trigger: { kind: "chain", routineId: "" } }),
    ).not.toBeNull();
  });
});
