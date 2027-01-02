import { describe, expect, it } from "vitest";
import {
  SEEN_RUNS_CAP,
  diffGitRepo,
  type GitObservation,
  type GitRepoState,
} from "./git-events.js";

const run = (id: number) => ({ id, title: `CI ${id}`, url: `https://example.test/runs/${id}` });

const base: GitObservation = {
  branch: "main",
  head: "aaaaaaa1111",
  subject: "fix: tidy",
  remoteHead: "aaaaaaa1111",
  failedRuns: [],
};

/** A state after a first poll of `base`, taken at time 0. */
function baselined(over: Partial<GitObservation> = {}): GitRepoState {
  return diffGitRepo(undefined, { ...base, ...over }, 0).state;
}

describe("diffGitRepo: baseline", () => {
  it("reports nothing on the first poll, and remembers the failing runs it saw", () => {
    const { drafts, state } = diffGitRepo(undefined, { ...base, failedRuns: [run(7)] }, 1000);
    expect(drafts).toEqual([]);
    expect(state).toMatchObject({
      branch: "main",
      head: "aaaaaaa1111",
      seenRuns: [7],
      ciBaselined: true,
      polledAt: 1000,
    });
  });

  it("treats a new branch as a new baseline", () => {
    const prev = baselined();
    const { drafts } = diffGitRepo(prev, { ...base, branch: "feature/x", head: "bbbbbbb2222" }, 5);
    expect(drafts).toEqual([]);
  });
});

describe("diffGitRepo: commits and pushes", () => {
  it("reports a new local commit once, with its short sha and subject first", () => {
    const prev = baselined();
    const { drafts, state } = diffGitRepo(
      prev,
      { ...base, head: "bbbbbbb2222", subject: "feat: push" },
      10,
    );
    expect(drafts).toEqual([{ event: "commit", detail: "commit bbbbbbb on main: feat: push" }]);
    expect(state.head).toBe("bbbbbbb2222");
    const again = diffGitRepo(state, { ...base, head: "bbbbbbb2222", subject: "feat: push" }, 20);
    expect(again.drafts).toEqual([]);
  });

  it("reports a push when origin's branch moves, without a commit", () => {
    const prev = baselined();
    const { drafts } = diffGitRepo(
      prev,
      { ...base, remoteHead: "ccccccc3333", subject: "fix: tidy" },
      10,
    );
    expect(drafts).toEqual([{ event: "push", detail: "push ccccccc to origin/main: fix: tidy" }]);
  });

  it("reports both a commit and a push when a commit is pushed", () => {
    const prev = baselined();
    const { drafts } = diffGitRepo(
      prev,
      { ...base, head: "ddddddd4444", remoteHead: "ddddddd4444" },
      10,
    );
    expect(drafts.map((d) => d.event)).toEqual(["commit", "push"]);
  });

  it("reports no push when origin has no copy of the branch", () => {
    const prev = baselined();
    const { drafts } = diffGitRepo(
      prev,
      { ...base, remoteHead: undefined, head: "eeeeeee5555" },
      10,
    );
    expect(drafts.map((d) => d.event)).toEqual(["commit"]);
  });
});

describe("diffGitRepo: CI runs", () => {
  it("reports a failed run once, as a ci_failure whose text starts with that name", () => {
    const prev = baselined();
    const first = diffGitRepo(prev, { ...base, failedRuns: [run(9)] }, 10);
    expect(first.drafts).toEqual([
      {
        event: "ci_failure",
        detail: "ci_failure run 9 failed on main: CI 9 https://example.test/runs/9",
      },
    ]);
    const second = diffGitRepo(first.state, { ...base, failedRuns: [run(9)] }, 20);
    expect(second.drafts).toEqual([]);
  });

  it("keeps the CI baseline when gh cannot be read, so old failures do not fire later", () => {
    const first = diffGitRepo(undefined, base, 0, "gh: not logged in");
    expect(first.state).toMatchObject({ ciBaselined: false, ciError: "gh: not logged in" });
    // The runs gh reads after it recovers are history, since this is the first CI read that worked.
    const recovered = diffGitRepo(first.state, { ...base, failedRuns: [run(5)] }, 60);
    expect(recovered.drafts).toEqual([]);
    expect(recovered.state).toMatchObject({ ciBaselined: true, seenRuns: [5], ciError: undefined });
    const later = diffGitRepo(recovered.state, { ...base, failedRuns: [run(5), run(6)] }, 120);
    expect(later.drafts).toHaveLength(1);
    expect(later.drafts[0]?.detail).toContain("run 6");
  });

  it("keeps the remembered runs through a gh error, so nothing is reported twice", () => {
    const prev = baselined({ failedRuns: [run(3)] });
    const errored = diffGitRepo(prev, base, 30, "gh: timeout");
    expect(errored.drafts).toEqual([]);
    expect(errored.state.seenRuns).toEqual([3]);
    const back = diffGitRepo(errored.state, { ...base, failedRuns: [run(3)] }, 60);
    expect(back.drafts).toEqual([]);
  });

  it("caps the remembered run ids", () => {
    let state = baselined();
    for (let id = 1; id <= SEEN_RUNS_CAP + 20; id += 1) {
      state = diffGitRepo(state, { ...base, failedRuns: [run(id)] }, id).state;
    }
    expect(state.seenRuns).toHaveLength(SEEN_RUNS_CAP);
    expect(state.seenRuns.at(-1)).toBe(SEEN_RUNS_CAP + 20);
  });

  it("truncates a very long run title", () => {
    const prev = baselined();
    const long = { id: 11, title: "x".repeat(500), url: "https://example.test/runs/11" };
    const { drafts } = diffGitRepo(prev, { ...base, failedRuns: [long] }, 10);
    expect(drafts[0]?.detail.length).toBeLessThan(300);
    expect(drafts[0]?.detail).toContain("...");
  });
});
