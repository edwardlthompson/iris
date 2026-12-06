import { describe, expect, it } from "vitest";
import { GithubConnector, assertNotMerge, type GithubRunner } from "./github-connector.js";

const PR_ROW = {
  number: 12,
  title: "Add routines",
  url: "https://github.com/o/r/pull/12",
  repository: { nameWithOwner: "o/r" },
  updatedAt: "2026-12-05T10:00:00Z",
};

/** A fake gh: records each call and answers from a table keyed by the start of the joined args. */
function fakeGh(answers: Record<string, string>) {
  const calls: string[][] = [];
  const run: GithubRunner = async (args) => {
    calls.push([...args]);
    const key = args.join(" ");
    const hit = Object.keys(answers).find((prefix) => key.startsWith(prefix));
    if (hit === undefined) throw new Error(`fake gh has no answer for: ${key}`);
    return answers[hit] ?? "";
  };
  return { run, calls, answers };
}

describe("GithubConnector reads", () => {
  it("runs a read at Ask through gh search", async () => {
    const gh = fakeGh({ "search prs --author=@me": JSON.stringify([PR_ROW]) });
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    const res = await conn.read("prs");
    expect(res).toEqual({
      status: "done",
      value: [
        {
          kind: "pr",
          repo: "o/r",
          number: 12,
          title: "Add routines",
          url: "https://github.com/o/r/pull/12",
          updatedAt: "2026-12-05T10:00:00Z",
        },
      ],
    });
    expect(gh.calls).toHaveLength(1);
  });

  it("holds a read at Ultra safe, which asks before every tool use", async () => {
    const gh = fakeGh({ "search prs --author=@me": JSON.stringify([PR_ROW]) });
    const conn = new GithubConnector({ level: "ultra", runner: gh.run });
    const res = await conn.read("prs");
    expect(res.status).toBe("held");
    expect(gh.calls).toHaveLength(0);
  });

  it("returns an error result when gh prints something that is not a list", async () => {
    const gh = fakeGh({ "search prs --author=@me": "not json" });
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    const res = await conn.read("prs");
    expect(res.status).toBe("error");
  });

  it("reads mentions and ignores other notification reasons", async () => {
    const notes = [
      {
        reason: "mention",
        updated_at: "2026-12-05T11:00:00Z",
        repository: { full_name: "o/r" },
        subject: {
          title: "Fix the lint",
          type: "PullRequest",
          url: "https://api.github.com/repos/o/r/pulls/7",
        },
      },
      {
        reason: "review_requested",
        updated_at: "2026-12-05T11:00:00Z",
        repository: { full_name: "o/r" },
        subject: {
          title: "Other",
          type: "PullRequest",
          url: "https://api.github.com/repos/o/r/pulls/8",
        },
      },
    ];
    const gh = fakeGh({ "api notifications": JSON.stringify(notes) });
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    const res = await conn.read("mentions");
    expect(res).toEqual({
      status: "done",
      value: [
        {
          kind: "mention",
          repo: "o/r",
          number: 7,
          title: "Fix the lint",
          url: "https://github.com/o/r/pull/7",
          updatedAt: "2026-12-05T11:00:00Z",
        },
      ],
    });
  });

  it("reads CI checks for the PRs the user authored", async () => {
    const gh = fakeGh({
      "search prs --author=@me": JSON.stringify([PR_ROW]),
      "pr checks 12": JSON.stringify([
        { name: "Iris - Lint, Test", state: "FAILURE", link: "https://example.test/run/1" },
      ]),
    });
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    const res = await conn.checks();
    expect(res).toEqual({
      status: "done",
      value: [
        {
          repo: "o/r",
          number: 12,
          name: "Iris - Lint, Test",
          state: "FAILURE",
          link: "https://example.test/run/1",
        },
      ],
    });
  });
});

describe("GithubConnector writes", () => {
  it("holds a comment until it is approved, even at Turbo", async () => {
    const gh = fakeGh({ "pr comment 12": "https://github.com/o/r/pull/12#issuecomment-1" });
    const conn = new GithubConnector({ level: "turbo", runner: gh.run });
    const held = await conn.comment({ kind: "pr", repo: "o/r", number: 12, body: "Looks good" });
    expect(held.status).toBe("held");
    expect(gh.calls).toHaveLength(0);
    if (held.status !== "held") throw new Error("expected a held comment");
    const done = await conn.approve(held.id);
    expect(done).toEqual({
      status: "done",
      value: "https://github.com/o/r/pull/12#issuecomment-1",
    });
    expect(gh.calls).toEqual([["pr", "comment", "12", "--repo", "o/r", "--body", "Looks good"]]);
    expect(conn.listHeld()).toEqual([]);
  });

  it("drops a held comment when it is rejected", async () => {
    const gh = fakeGh({});
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    const held = await conn.comment({ kind: "issue", repo: "o/r", number: 3, body: "No" });
    if (held.status !== "held") throw new Error("expected a held comment");
    expect(conn.reject(held.id)).toBe(true);
    expect((await conn.approve(held.id)).status).toBe("error");
    expect(gh.calls).toHaveLength(0);
  });

  it("holds a new PR until it is approved", async () => {
    const gh = fakeGh({ "pr create": "https://github.com/o/r/pull/20" });
    const conn = new GithubConnector({ level: "auto", runner: gh.run });
    const held = await conn.openPr({
      repo: "o/r",
      base: "main",
      head: "feature/x",
      title: "Add x",
      body: "Details",
    });
    expect(held.status).toBe("held");
    expect(gh.calls).toHaveLength(0);
    if (held.status !== "held") throw new Error("expected a held PR");
    await conn.approve(held.id);
    expect(gh.calls).toEqual([
      [
        "pr",
        "create",
        "--repo",
        "o/r",
        "--base",
        "main",
        "--head",
        "feature/x",
        "--title",
        "Add x",
        "--body",
        "Details",
      ],
    ]);
  });

  it("validates the repo and number before it holds anything", async () => {
    const gh = fakeGh({});
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    await expect(
      conn.comment({ kind: "pr", repo: "o/r; rm -rf /", number: 1, body: "x" }),
    ).rejects.toThrow(/repo/);
    await expect(conn.comment({ kind: "pr", repo: "o/r", number: 0, body: "x" })).rejects.toThrow(
      /number/,
    );
    expect(conn.listHeld()).toEqual([]);
  });
});

describe("GithubConnector never merges", () => {
  it("refuses any gh command that merges", () => {
    expect(() => assertNotMerge(["pr", "merge", "12"])).toThrow(/merge/);
    expect(() => assertNotMerge(["pr", "comment", "12", "--body", "merge soon"])).not.toThrow();
  });

  it("has no merge method", () => {
    const names = Object.getOwnPropertyNames(GithubConnector.prototype);
    expect(names.some((name) => /merge/i.test(name))).toBe(false);
  });
});

describe("GithubConnector polling", () => {
  it("reports only items that are new or updated since the last poll", async () => {
    const gh = fakeGh({
      "search prs --author=@me": JSON.stringify([PR_ROW]),
      "search prs --review-requested=@me": "[]",
      "search issues --involves=@me": "[]",
      "api notifications": "[]",
      "pr checks 12": "[]",
    });
    const conn = new GithubConnector({ level: "ask", runner: gh.run });

    const first = await conn.pollOnce();
    if (first.status !== "done") throw new Error(`poll failed: ${JSON.stringify(first)}`);
    expect(first.value.items).toHaveLength(1);

    const second = await conn.pollOnce();
    if (second.status !== "done") throw new Error(`poll failed: ${JSON.stringify(second)}`);
    expect(second.value.items).toHaveLength(0);

    gh.answers["search prs --author=@me"] = JSON.stringify([
      { ...PR_ROW, updatedAt: "2026-12-05T12:00:00Z" },
    ]);
    const third = await conn.pollOnce();
    if (third.status !== "done") throw new Error(`poll failed: ${JSON.stringify(third)}`);
    expect(third.value.items).toHaveLength(1);
    expect(third.value.items[0]?.updatedAt).toBe("2026-12-05T12:00:00Z");
  });

  it("keeps the first source when a PR is both authored and mentioned", async () => {
    const notes = [
      {
        reason: "mention",
        updated_at: "2026-12-05T11:00:00Z",
        repository: { full_name: "o/r" },
        subject: {
          title: "Add routines",
          type: "PullRequest",
          url: "https://api.github.com/repos/o/r/pulls/12",
        },
      },
    ];
    const gh = fakeGh({
      "search prs --author=@me": JSON.stringify([PR_ROW]),
      "search prs --review-requested=@me": "[]",
      "search issues --involves=@me": "[]",
      "api notifications": JSON.stringify(notes),
      "pr checks 12": "[]",
    });
    const conn = new GithubConnector({ level: "ask", runner: gh.run });
    const res = await conn.pollOnce();
    if (res.status !== "done") throw new Error(`poll failed: ${JSON.stringify(res)}`);
    expect(res.value.items).toHaveLength(1);
    expect(res.value.items[0]?.kind).toBe("pr");
  });
});
