import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { RunLimiter } from "./limits.js";
import {
  checkRoutineInput,
  matchesGitEvent,
  newTickState,
  tickRoutines,
  type Routine,
  type TickDeps,
} from "./routines.js";
import {
  drainRoutineEvents,
  pushRoutineEvent,
  takeRoutineEvents,
  type ExternalRoutineEvent,
} from "./webhook-server.js";

type GitTrigger = Extract<Routine["trigger"], { kind: "git" }>;

function gitRoutine(id: string, trigger: GitTrigger): Routine {
  return {
    id,
    botId: "b1",
    name: id,
    trigger,
    prompt: "Look at the change",
    enabled: true,
    createdAt: 0,
    runs: [],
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

function input(trigger: GitTrigger) {
  return { botId: "b1", name: "Git", prompt: "Look at the change", trigger };
}

function queued(over: Partial<ExternalRoutineEvent>): ExternalRoutineEvent {
  return { kind: "git", detail: "", at: 0, takenBy: [], ...over };
}

describe("checkRoutineInput: git triggers", () => {
  it("accepts a repo folder with a branch, and a trigger with no repo as before", () => {
    expect(
      checkRoutineInput(
        input({ kind: "git", event: "push", repo: resolve("repo"), branch: "main" }),
      ),
    ).toBeNull();
    expect(checkRoutineInput(input({ kind: "git", event: "commit" }))).toBeNull();
  });

  it("refuses a relative repo path", () => {
    expect(checkRoutineInput(input({ kind: "git", event: "push", repo: "repo" }))).toMatch(
      /absolute/,
    );
  });

  it("refuses an unknown event", () => {
    const bad = { kind: "git", event: "merge" } as unknown as GitTrigger;
    expect(checkRoutineInput(input(bad))).toMatch(/push, commit, ci_failure or ci_success/);
  });

  it("refuses a branch name with spaces or shell characters", () => {
    expect(
      checkRoutineInput(input({ kind: "git", event: "push", branch: "main; rm -rf" })),
    ).toMatch(/branch/);
  });
});

describe("matchesGitEvent", () => {
  const repo = resolve("repo-a");

  it("matches a producer event only for its event name and its repo", () => {
    const push = queued({ detail: "push abc", tag: repo, event: "push" });
    expect(matchesGitEvent(push, { event: "push", repo })).toBe(true);
    expect(matchesGitEvent(push, { event: "commit", repo })).toBe(false);
    expect(matchesGitEvent(push, { event: "push", repo: resolve("repo-b") })).toBe(false);
  });

  it("does not let a commit subject that says push fire a push trigger", () => {
    const commit = queued({
      detail: "commit abc on main: push the docs",
      tag: repo,
      event: "commit",
    });
    expect(matchesGitEvent(commit, { event: "push", repo })).toBe(false);
  });

  it("matches a manual event with no name by its text, and only for a trigger with no repo", () => {
    const manual = queued({ detail: "CI failed on main" });
    expect(matchesGitEvent(manual, { event: "ci_failure" })).toBe(false);
    expect(matchesGitEvent(queued({ detail: "ci_failure on main" }), { event: "ci_failure" })).toBe(
      true,
    );
    expect(matchesGitEvent(manual, { event: "ci_failure", repo })).toBe(false);
  });
});

describe("takeRoutineEvents", () => {
  it("lets each routine take an event once, and leaves it for the others", () => {
    drainRoutineEvents();
    const repo = resolve("repo-take");
    pushRoutineEvent("git", "push 1", { tag: repo, event: "push" });
    expect(takeRoutineEvents("git", "r1", () => true)).toHaveLength(1);
    expect(takeRoutineEvents("git", "r1", () => true)).toHaveLength(0);
    expect(takeRoutineEvents("git", "r2", () => true)).toHaveLength(1);
  });
});

describe("tickRoutines: git routines", () => {
  it("runs a repo-scoped push routine once for its push, and never for a commit", async () => {
    drainRoutineEvents();
    const repo = resolve("repo-a");
    const routine = gitRoutine("g1", { kind: "git", event: "push", repo });
    pushRoutineEvent("git", "commit abc1234 on main: x", { tag: repo, event: "commit" });
    pushRoutineEvent("git", "push abc1234 to origin/main: x", { tag: repo, event: "push" });
    const runMain = vi.fn<
      (routine: Routine, context: string) => Promise<{ ok: boolean; text: string }>
    >(async () => ({ ok: true, text: "ok" }));

    const list = await tickRoutines([routine], 1000, deps({ runMain }), newTickState());
    expect(runMain).toHaveBeenCalledTimes(1);
    expect(String(runMain.mock.calls[0]?.[1])).toContain("Event (git): push abc1234");

    await tickRoutines(list, 2000, deps({ runMain }), newTickState());
    expect(runMain).toHaveBeenCalledTimes(1);
  });

  it("does not run a routine for an event from another folder", async () => {
    drainRoutineEvents();
    const routine = gitRoutine("g2", { kind: "git", event: "push", repo: resolve("repo-mine") });
    pushRoutineEvent("git", "push 9 to origin/main: y", {
      tag: resolve("repo-other"),
      event: "push",
    });
    const runMain = vi.fn(async () => ({ ok: true, text: "ok" }));
    await tickRoutines([routine], 1000, deps({ runMain }), newTickState());
    expect(runMain).not.toHaveBeenCalled();
  });

  it("keeps a repo-less routine working on a manual event, as before", async () => {
    drainRoutineEvents();
    const routine = gitRoutine("g3", { kind: "git", event: "push" });
    pushRoutineEvent("git", "push by hand");
    const runMain = vi.fn(async () => ({ ok: true, text: "ok" }));
    await tickRoutines([routine], 1000, deps({ runMain }), newTickState());
    expect(runMain).toHaveBeenCalledTimes(1);
  });
});
