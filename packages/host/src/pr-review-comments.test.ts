import { describe, expect, it } from "vitest";
import { formatReviewComments, readPrReviewComments } from "./pr-review-comments.js";

describe("pull-request review comments, read only (A-052)", () => {
  it("lists each inline comment with its file, line, author and text", () => {
    const text = formatReviewComments([
      {
        path: "src/a.ts",
        line: 12,
        user: { login: "reviewer-one" },
        body: "Handle the empty list.",
      },
      { path: "src/b.ts", original_line: 4, user: { login: "reviewer-two" }, body: "Rename this." },
    ]);
    expect(text).toContain("- src/a.ts:12 — reviewer-one: Handle the empty list.");
    expect(text).toContain("- src/b.ts:4 — reviewer-two: Rename this.");
  });

  it("says so when the pull request has no review comments", () => {
    expect(formatReviewComments([])).toBe("No review comments on this pull request.");
  });

  it("cuts a long comment to 280 characters and lists at most 40 comments", () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      path: `f${i}.ts`,
      line: i,
      user: { login: "r" },
      body: "x".repeat(900),
    }));
    const text = formatReviewComments(items);
    expect(text).not.toContain("x".repeat(281));
    expect(text).toContain("x".repeat(280) + "…");
    expect(text).toContain("…(+20 more)");
  });

  it("tolerates a comment with missing fields", () => {
    const text = formatReviewComments([{}] as unknown[]);
    expect(text).toContain("(no file) — unknown: (no text)");
  });

  it("collapses line breaks inside a comment so each comment stays on one line", () => {
    const text = formatReviewComments([
      { path: "a.ts", line: 1, user: { login: "r" }, body: "first\n\nsecond" },
    ]);
    expect(text).toContain("a.ts:1 — r: first second");
  });
});

describe("reading the review comments of the current branch's pull request", () => {
  it("asks gh for the pull request number, then for its comments", async () => {
    const calls: string[][] = [];
    const run = async (args: string[]) => {
      calls.push(args);
      if (args[0] === "pr") return JSON.stringify({ number: 7 });
      return JSON.stringify([
        { path: "src/a.ts", line: 3, user: { login: "rev" }, body: "Check this." },
      ]);
    };
    const res = await readPrReviewComments("/repo", run);
    expect(res.ok).toBe(true);
    expect(res.text).toContain("Review comments on PR #7:");
    expect(res.text).toContain("- src/a.ts:3 — rev: Check this.");
    expect(calls[0]).toEqual(["pr", "view", "--json", "number"]);
    expect(calls[1]?.[0]).toBe("api");
    expect(calls[1]?.[1]).toContain("/pulls/7/comments");
  });

  it("reports no pull request when the branch has none, using gh's own message", async () => {
    const run = async () => {
      const err = Object.assign(new Error("Command failed: gh pr view"), {
        stderr: 'no pull requests found for branch "fix/x"\n',
      });
      throw err;
    };
    const res = await readPrReviewComments("/repo", run);
    expect(res.ok).toBe(false);
    expect(res.text).toBe(
      'No pull request found for this branch: no pull requests found for branch "fix/x"',
    );
  });

  it("reports a failed comment read without a number of comments", async () => {
    const run = async (args: string[]) => {
      if (args[0] === "pr") return JSON.stringify({ number: 9 });
      throw new Error("HTTP 502");
    };
    const res = await readPrReviewComments("/repo", run);
    expect(res.ok).toBe(false);
    expect(res.text).toContain("Could not read the review comments on PR #9");
  });
});
