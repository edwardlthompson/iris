import { describe, expect, it } from "vitest";
import { diffGitRepo, type GitDoneRun, type GitObservation } from "./git-events.js";

const base: GitObservation = {
  branch: "main",
  head: "aaaaaaa1111",
  subject: "fix: tidy",
  remoteHead: "aaaaaaa1111",
  failedRuns: [],
};

const finished = (id: number, conclusion: string): GitDoneRun => ({
  id,
  conclusion,
  title: "ok",
  url: `https://example.test/runs/${id}`,
});

describe("diffGitRepo: ci_success events", () => {
  it("queues a ci_success event when the newest run completes green", () => {
    const first = diffGitRepo(undefined, { ...base, latestDone: finished(10, "success") }, 0).state;
    const second = diffGitRepo(first, { ...base, latestDone: finished(11, "success") }, 1);
    expect(second.drafts).toEqual([
      {
        event: "ci_success",
        detail: "ci_success run 11 passed on main: ok https://example.test/runs/11",
      },
    ]);
  });

  it("queues no ci_success for a red run, or for a run it already reported", () => {
    const first = diffGitRepo(undefined, { ...base, latestDone: finished(10, "success") }, 0).state;
    const red = diffGitRepo(first, { ...base, latestDone: finished(11, "failure") }, 1);
    expect(red.drafts.map((d) => d.event)).not.toContain("ci_success");
    const repeat = diffGitRepo(red.state, { ...base, latestDone: finished(11, "failure") }, 2);
    expect(repeat.drafts).toEqual([]);
  });
});
