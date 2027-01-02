import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  GIT_POLL_MS,
  parseFailedRuns,
  pollGitRepos,
  type GitPollDeps,
  type GitRun,
} from "./git-events-poll.js";
import type { GitRepoState } from "./git-events.js";

type Fake = {
  branch: string;
  head: string;
  subject: string;
  remote?: string | undefined;
  gh: string | Error;
};

/** A fake `git` and `gh`. Only the commands the poller uses are answered; any other command fails the test. */
function fakeGit(over: Partial<Fake> = {}): { fake: Fake; run: GitRun } {
  const fake: Fake = {
    branch: "main",
    head: "aaaaaaa1111",
    subject: "fix: tidy",
    remote: "aaaaaaa1111",
    gh: "[]",
    ...over,
  };
  const run: GitRun = async (file, args) => {
    if (file === "gh") {
      if (fake.gh instanceof Error) throw fake.gh;
      return fake.gh;
    }
    const key = args.join(" ");
    if (key === "rev-parse --abbrev-ref HEAD") return `${fake.branch}\n`;
    if (key === `rev-parse --verify refs/heads/${fake.branch}`) return `${fake.head}\n`;
    if (key === `log -1 --format=%s ${fake.head}`) return `${fake.subject}\n`;
    if (key === `rev-parse --verify --quiet refs/remotes/origin/${fake.branch}`) {
      if (!fake.remote) throw new Error("not a valid ref");
      return `${fake.remote}\n`;
    }
    throw new Error(`unexpected git call: ${key}`);
  };
  return { fake, run };
}

type Pushed = { repo: string; event: string; detail: string };

/** The deps for one poll series: a clock the test moves, a state store, and a list of the events pushed. */
function harness(run: GitRun) {
  const clock = { now: 0 };
  let store: Record<string, GitRepoState> = {};
  const pushed: Pushed[] = [];
  const deps: GitPollDeps = {
    run,
    readStates: () => store,
    writeStates: (states) => {
      store = states;
    },
    push: (repo, draft) => pushed.push({ repo, event: draft.event, detail: draft.detail }),
    now: () => clock.now,
  };
  return { deps, clock, pushed, states: () => store };
}

const REPO = resolve("repo-under-test");
const watch = [{ repo: REPO }];

describe("pollGitRepos", () => {
  it("sets a baseline on the first poll, then reports a new commit and a push, tagged with the repo", async () => {
    const { fake, run } = fakeGit();
    const h = harness(run);
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([]);
    expect(h.states()[REPO]).toMatchObject({ branch: "main", head: "aaaaaaa1111" });

    fake.head = "bbbbbbb2222";
    fake.remote = "bbbbbbb2222";
    fake.subject = "feat: new";
    h.clock.now = GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([
      { repo: REPO, event: "commit", detail: "commit bbbbbbb on main: feat: new" },
      { repo: REPO, event: "push", detail: "push bbbbbbb to origin/main: feat: new" },
    ]);
  });

  it("does not read a repo again within a minute", async () => {
    const { run } = fakeGit();
    const spy = vi.fn(run);
    const h = harness(spy);
    await pollGitRepos(watch, h.deps);
    const calls = spy.mock.calls.length;
    h.clock.now = GIT_POLL_MS - 1;
    await pollGitRepos(watch, h.deps);
    expect(spy.mock.calls.length).toBe(calls);
    h.clock.now = GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(spy.mock.calls.length).toBeGreaterThan(calls);
  });

  it("reports a failed CI run once, and keeps old runs quiet through a gh error", async () => {
    const failing = JSON.stringify([
      {
        databaseId: 42,
        conclusion: "failure",
        status: "completed",
        displayTitle: "ci",
        url: "https://example.test/42",
      },
      {
        databaseId: 41,
        conclusion: "success",
        status: "completed",
        displayTitle: "ok",
        url: "https://example.test/41",
      },
      {
        databaseId: 40,
        conclusion: "",
        status: "in_progress",
        displayTitle: "run",
        url: "https://example.test/40",
      },
    ]);
    const { fake, run } = fakeGit();
    const h = harness(run);
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([]);

    fake.gh = failing;
    h.clock.now = GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([
      {
        repo: REPO,
        event: "ci_failure",
        detail: "ci_failure run 42 failed on main: ci https://example.test/42",
      },
    ]);

    h.clock.now = 2 * GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toHaveLength(1);

    fake.gh = new Error("gh: not logged in");
    h.clock.now = 3 * GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toHaveLength(1);
    expect(h.states()[REPO]?.ciError).toContain("not logged in");

    fake.gh = failing;
    h.clock.now = 4 * GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toHaveLength(1);
  });

  it("does not report CI history that was already failing when gh first worked after an error", async () => {
    const twoFailing = JSON.stringify([
      {
        databaseId: 6,
        conclusion: "failure",
        status: "completed",
        displayTitle: "six",
        url: "https://example.test/6",
      },
      {
        databaseId: 5,
        conclusion: "failure",
        status: "completed",
        displayTitle: "five",
        url: "https://example.test/5",
      },
    ]);
    const { fake, run } = fakeGit({ gh: new Error("gh: timeout") });
    const h = harness(run);
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([]);

    fake.gh = twoFailing;
    h.clock.now = GIT_POLL_MS;
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([]);
  });

  it("skips a detached HEAD, and keeps no state for it", async () => {
    const { run } = fakeGit({ branch: "HEAD" });
    const h = harness(run);
    await pollGitRepos(watch, h.deps);
    expect(h.pushed).toEqual([]);
    expect(h.states()[REPO]).toBeUndefined();
  });

  it("reads each folder once, even when two routines name it", async () => {
    const { run } = fakeGit();
    const spy = vi.fn(run);
    const h = harness(spy);
    await pollGitRepos([{ repo: REPO }, { repo: REPO, branch: "main" }], h.deps);
    const headReads = spy.mock.calls.filter(
      ([, args]) => args.join(" ") === "rev-parse --abbrev-ref HEAD",
    );
    expect(headReads).toHaveLength(0);
    const branchReads = spy.mock.calls.filter(
      ([, args]) =>
        args[0] === "rev-parse" && args[1] === "--verify" && args[2] === "refs/heads/main",
    );
    expect(branchReads).toHaveLength(1);
  });
});

describe("parseFailedRuns", () => {
  it("keeps only completed failed runs with a number and a link", () => {
    const text = JSON.stringify([
      { databaseId: 1, conclusion: "failure", status: "completed", displayTitle: "a", url: "u1" },
      { databaseId: 2, conclusion: "success", status: "completed", displayTitle: "b", url: "u2" },
      { databaseId: 3, conclusion: "failure", status: "in_progress", displayTitle: "c", url: "u3" },
      { databaseId: "4", conclusion: "failure", status: "completed", displayTitle: "d", url: "u4" },
      null,
      "not a run",
    ]);
    expect(parseFailedRuns(text)).toEqual([{ id: 1, title: "a", url: "u1" }]);
  });

  it("gives a run with no title a plain name, and returns nothing for a non-list", () => {
    expect(
      parseFailedRuns(
        JSON.stringify([{ databaseId: 9, conclusion: "failure", status: "completed", url: "u9" }]),
      ),
    ).toEqual([{ id: 9, title: "CI run", url: "u9" }]);
    expect(parseFailedRuns("{}")).toEqual([]);
  });

  it("throws on text that is not JSON, so the caller can report the gh error", () => {
    expect(() => parseFailedRuns("not json")).toThrow();
  });
});
