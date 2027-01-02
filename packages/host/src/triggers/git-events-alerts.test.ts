import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { onCiFinished, emitCiFinished, type CiFinishedAlert } from "./ci-alerts.js";
import {
  GIT_POLL_MS,
  parseRuns,
  pollGitRepos,
  type GitPollDeps,
  type GitRun,
} from "./git-events-poll.js";
import { diffGitRepo, type GitDoneRun, type GitObservation } from "./git-events.js";

const base: GitObservation = {
  branch: "main",
  head: "aaaaaaa1111",
  subject: "fix: tidy",
  remoteHead: "aaaaaaa1111",
  failedRuns: [],
};

const done = (id: number, conclusion = "success"): GitDoneRun => ({
  id,
  conclusion,
  title: `run ${id}`,
  url: `https://example.test/runs/${id}`,
});

describe("diffGitRepo: finished CI runs", () => {
  it("does not announce the run that was newest at the baseline", () => {
    const { finished, state } = diffGitRepo(undefined, { ...base, latestDone: done(10) }, 0);
    expect(finished).toBeUndefined();
    expect(state.lastDoneRunId).toBe(10);
  });

  it("announces a newly completed run once", () => {
    const first = diffGitRepo(undefined, { ...base, latestDone: done(10) }, 0).state;
    const second = diffGitRepo(first, { ...base, latestDone: done(11, "failure") }, GIT_POLL_MS);
    expect(second.finished).toEqual(done(11, "failure"));
    const third = diffGitRepo(
      second.state,
      { ...base, latestDone: done(11, "failure") },
      2 * GIT_POLL_MS,
    );
    expect(third.finished).toBeUndefined();
  });

  it("keeps the last finished run through a gh error, and announces nothing during it", () => {
    const first = diffGitRepo(undefined, { ...base, latestDone: done(10) }, 0).state;
    const errored = diffGitRepo(
      first,
      { ...base, latestDone: undefined },
      GIT_POLL_MS,
      "gh: timeout",
    );
    expect(errored.finished).toBeUndefined();
    expect(errored.state.lastDoneRunId).toBe(10);
    const back = diffGitRepo(errored.state, { ...base, latestDone: done(12) }, 2 * GIT_POLL_MS);
    expect(back.finished?.id).toBe(12);
  });

  it("announces nothing while the CI baseline is not yet set", () => {
    const errored = diffGitRepo(undefined, base, 0, "gh: not logged in").state;
    const first = diffGitRepo(errored, { ...base, latestDone: done(7) }, GIT_POLL_MS);
    expect(first.finished).toBeUndefined();
  });

  it("announces the first completed run on a repo that had none at the baseline", () => {
    const first = diffGitRepo(undefined, base, 0).state;
    const next = diffGitRepo(first, { ...base, latestDone: done(3) }, GIT_POLL_MS);
    expect(next.finished?.id).toBe(3);
  });
});

describe("ci-alerts", () => {
  it("delivers an emitted alert to each listener until it unsubscribes", () => {
    const got: CiFinishedAlert[] = [];
    const off = onCiFinished((alert) => got.push(alert));
    const alert: CiFinishedAlert = {
      repo: "/r",
      branch: "main",
      runId: 1,
      conclusion: "success",
      title: "t",
      url: "u",
      at: 0,
    };
    emitCiFinished(alert);
    off();
    emitCiFinished({ ...alert, runId: 2 });
    expect(got.map((a) => a.runId)).toEqual([1]);
  });
});

describe("parseRuns: the newest completed run", () => {
  it("skips runs still in progress and reads the newest finished one, of any result", () => {
    const text = JSON.stringify([
      { databaseId: 9, conclusion: "", status: "in_progress", displayTitle: "busy", url: "u9" },
      {
        databaseId: 8,
        conclusion: "cancelled",
        status: "completed",
        displayTitle: "stopped",
        url: "u8",
      },
      {
        databaseId: 7,
        conclusion: "failure",
        status: "completed",
        displayTitle: "broken",
        url: "u7",
      },
    ]);
    const read = parseRuns(text);
    expect(read.latestDone).toEqual({
      id: 8,
      conclusion: "cancelled",
      title: "stopped",
      url: "u8",
    });
    expect(read.failed).toEqual([{ id: 7, title: "broken", url: "u7" }]);
  });
});

describe("pollGitRepos: CI-finished alerts", () => {
  const REPO = resolve("repo-alerts");

  function harness() {
    let gh = "[]";
    let now = 0;
    let store: Record<string, import("./git-events.js").GitRepoState> = {};
    const alerts: Array<{ repo: string; branch: string; run: GitDoneRun }> = [];
    const run: GitRun = async (file, args) => {
      if (file === "gh") return gh;
      const key = args.join(" ");
      if (key === "rev-parse --abbrev-ref HEAD") return "main\n";
      if (key === "rev-parse --verify refs/heads/main") return "aaaaaaa1111\n";
      if (key.startsWith("log -1")) return "subject\n";
      if (key.startsWith("rev-parse --verify --quiet")) return "aaaaaaa1111\n";
      throw new Error(`unexpected ${key}`);
    };
    const deps = (listener?: GitPollDeps["alert"]): GitPollDeps => ({
      run,
      readStates: () => store,
      writeStates: (states) => {
        store = states;
      },
      push: () => undefined,
      alert: listener ?? ((repo, branch, doneRun) => alerts.push({ repo, branch, run: doneRun })),
      now: () => now,
    });
    return {
      alerts,
      setGh: (text: string) => {
        gh = text;
      },
      setNow: (t: number) => {
        now = t;
      },
      deps,
      states: () => store,
    };
  }

  it("alerts once when the newest completed run changes, and never for in-progress runs", async () => {
    const h = harness();
    await pollGitRepos([{ repo: REPO }], h.deps());
    expect(h.alerts).toEqual([]);

    h.setGh(
      JSON.stringify([
        {
          databaseId: 5,
          conclusion: "success",
          status: "completed",
          displayTitle: "ok",
          url: "u5",
        },
      ]),
    );
    h.setNow(GIT_POLL_MS);
    await pollGitRepos([{ repo: REPO }], h.deps());
    expect(h.alerts).toEqual([
      { repo: REPO, branch: "main", run: { id: 5, conclusion: "success", title: "ok", url: "u5" } },
    ]);

    h.setGh(
      JSON.stringify([
        { databaseId: 6, conclusion: "", status: "in_progress", displayTitle: "busy", url: "u6" },
        {
          databaseId: 5,
          conclusion: "success",
          status: "completed",
          displayTitle: "ok",
          url: "u5",
        },
      ]),
    );
    h.setNow(2 * GIT_POLL_MS);
    await pollGitRepos([{ repo: REPO }], h.deps());
    expect(h.alerts).toHaveLength(1);
  });

  it("saves the state even when an alert listener throws", async () => {
    const h = harness();
    await pollGitRepos([{ repo: REPO }], h.deps());
    h.setGh(
      JSON.stringify([
        { databaseId: 4, conclusion: "failure", status: "completed", displayTitle: "x", url: "u4" },
      ]),
    );
    h.setNow(GIT_POLL_MS);
    await pollGitRepos(
      [{ repo: REPO }],
      h.deps(() => {
        throw new Error("listener broke");
      }),
    );
    expect(h.states()[REPO]?.lastDoneRunId).toBe(4);
  });
});
