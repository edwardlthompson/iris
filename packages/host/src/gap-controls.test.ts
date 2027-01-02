import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleCodeExtraMessage, type BugbotTurnOpts } from "./control-code-extras.js";
import { loadDeployWatches, saveDeployWatches } from "./triggers/deploy-watch.js";

// The deploy watch file lives in IRIS_HOME, so each test gets its own folder.
let home: string;
let previousHome: string | undefined;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-home-"));
  previousHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (previousHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = previousHome;
  rmSync(home, { recursive: true, force: true });
});

function sendSpy() {
  const messages: Array<Record<string, unknown>> = [];
  return { messages, send: (payload: Record<string, unknown>) => void messages.push(payload) };
}

const legacyAudit = JSON.stringify({
  advisories: {
    "1": {
      module_name: "lodash",
      severity: "high",
      title: "Prototype Pollution",
      url: "https://github.com/advisories/GHSA-1",
      vulnerable_versions: "<4.17.21",
      patched_versions: ">=4.17.21",
    },
  },
});

describe("security scan controls (GAP-06)", () => {
  it("scans and returns the comment text, and does not post it", async () => {
    const s = sendSpy();
    const gh = vi.fn<(args: string[]) => Promise<string>>(async () => "");
    await handleCodeExtraMessage({ type: "security_scan" }, s.send, {
      root: "C:/repo",
      audit: async () => legacyAudit,
      gh,
    });
    expect(s.messages[0]).toMatchObject({ type: "security_scan_result", ok: true, total: 1 });
    expect(String(s.messages[0]?.text)).toContain("`lodash`");
    expect(gh).not.toHaveBeenCalled();
  });

  it("reports a failed scan, such as no network, as a failure", async () => {
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "security_scan" }, s.send, {
      root: "C:/repo",
      audit: async () => {
        throw new Error("offline");
      },
    });
    expect(s.messages[0]).toEqual({ type: "security_scan_result", ok: false, error: "offline" });
  });

  it("posts the comment only when the owner sends confirm: true", async () => {
    const gh = vi.fn<(args: string[]) => Promise<string>>(
      async () => "https://github.com/o/r/pull/5#issuecomment-9\n",
    );
    const refused = sendSpy();
    await handleCodeExtraMessage({ type: "security_scan_post", pr: 5 }, refused.send, {
      root: "C:/repo",
      audit: async () => legacyAudit,
      gh,
    });
    expect(refused.messages[0]).toMatchObject({ ok: false });
    expect(gh).not.toHaveBeenCalled();

    const posted = sendSpy();
    await handleCodeExtraMessage(
      { type: "security_scan_post", pr: 5, confirm: true },
      posted.send,
      {
        root: "C:/repo",
        audit: async () => legacyAudit,
        gh,
      },
    );
    expect(gh).toHaveBeenCalledTimes(1);
    expect(gh.mock.calls[0]?.[0]).toEqual([
      "pr",
      "comment",
      "5",
      "--body",
      expect.stringContaining("## Dependency audit"),
    ]);
    expect(posted.messages[0]).toMatchObject({
      type: "security_scan_post_result",
      ok: true,
      url: "https://github.com/o/r/pull/5#issuecomment-9",
    });
  });
});

describe("deploy watch controls (GAP-07)", () => {
  it("adds a watch, lists it, and refuses a plain-http public site", async () => {
    const added = sendSpy();
    await handleCodeExtraMessage(
      { type: "deploy_watch_add", url: "https://app.example.test/health", deployedSha: "abc1234" },
      added.send,
      { root: "C:/repo" },
    );
    expect(added.messages[0]).toMatchObject({ type: "deploy_watch_result", ok: true });

    const listed = sendSpy();
    await handleCodeExtraMessage({ type: "deploy_watch_list" }, listed.send, { root: "C:/repo" });
    expect(listed.messages[0]?.watches).toHaveLength(1);

    const refused = sendSpy();
    await handleCodeExtraMessage(
      { type: "deploy_watch_add", url: "http://public.test" },
      refused.send,
      {
        root: "C:/repo",
      },
    );
    expect(refused.messages[0]).toMatchObject({ ok: false });
  });

  it("reads the deployed commit from git when a repo is given and no commit is", async () => {
    const repo = resolve("repo-x");
    const git = vi.fn<(repo: string, args: string[]) => Promise<string>>(
      async () => "0123456789abcdef\n",
    );
    const s = sendSpy();
    await handleCodeExtraMessage(
      { type: "deploy_watch_add", url: "https://x.test", repo },
      s.send,
      {
        root: "C:/repo",
        git,
      },
    );
    expect(git).toHaveBeenCalledWith(repo, ["rev-parse", "HEAD"]);
    expect(loadDeployWatches(join(home, "deploy-watches.json"))[0]?.deployedSha).toBe(
      "0123456789abcdef",
    );
  });

  it("reverts only for a regressed watch, and only after confirm: true", async () => {
    const repo = resolve("repo-x");
    saveDeployWatches(join(home, "deploy-watches.json"), [
      {
        id: "w1",
        url: "https://x.test",
        repo,
        deployedSha: "abc1234",
        failuresToRegress: 3,
        status: "regressed",
        failures: 3,
        createdAt: 0,
      },
    ]);
    const git = vi.fn<(repo: string, args: string[]) => Promise<string>>(async () => "reverted\n");
    const refused = sendSpy();
    await handleCodeExtraMessage({ type: "deploy_revert_confirm", id: "w1" }, refused.send, {
      root: "C:/repo",
      git,
    });
    expect(refused.messages[0]).toMatchObject({ ok: false });
    expect(git).not.toHaveBeenCalled();

    const done = sendSpy();
    await handleCodeExtraMessage(
      { type: "deploy_revert_confirm", id: "w1", confirm: true },
      done.send,
      {
        root: "C:/repo",
        git,
      },
    );
    expect(git).toHaveBeenCalledWith(repo, ["revert", "--no-edit", "abc1234"]);
    expect(done.messages[0]).toMatchObject({ type: "deploy_revert_result", ok: true });
  });

  it("reports an unreadable deploy file, and leaves it as it was", async () => {
    const file = join(home, "deploy-watches.json");
    writeFileSync(file, "{ broken", "utf8");
    const s = sendSpy();
    await handleCodeExtraMessage({ type: "deploy_watch_add", url: "https://x.test" }, s.send, {
      root: "C:/repo",
    });
    expect(s.messages[0]).toMatchObject({
      ok: false,
      error: expect.stringContaining("unreadable"),
    });
    expect(readFileSync(file, "utf8")).toBe("{ broken");
  });
});

describe("PR comment fix (STR-09)", () => {
  it("turns a review comment into one approval-gated fix turn", async () => {
    const runTurn = vi.fn<(prompt: string, opts: BugbotTurnOpts) => Promise<{ text: string }>>(
      async () => ({ text: "changed the guard" }),
    );
    const s = sendSpy();
    await handleCodeExtraMessage(
      { type: "pr_comment_fix", path: "src/a.ts", line: 12, body: "Guard against null here" },
      s.send,
      { root: "C:/repo", runTurn, readDiff: async () => "diff --git a/src/a.ts b/src/a.ts" },
    );
    expect(s.messages[0]?.type).toBe("bugbot_fix_result");
    expect(runTurn.mock.calls[0]?.[0]).toContain("src/a.ts");
    expect(runTurn.mock.calls[0]?.[0]).toContain("Guard against null here");
    expect(runTurn.mock.calls[0]?.[1]).toMatchObject({ approval: "ask" });
  });

  it("refuses a comment that names no line, and runs no turn", async () => {
    const runTurn = vi.fn<(prompt: string, opts: BugbotTurnOpts) => Promise<{ text: string }>>(
      async () => ({ text: "" }),
    );
    const s = sendSpy();
    await handleCodeExtraMessage(
      { type: "pr_comment_fix", path: "src/a.ts", body: "no line" },
      s.send,
      {
        root: "C:/repo",
        runTurn,
      },
    );
    expect(s.messages[0]).toMatchObject({ type: "bugbot_fix_result", ok: false });
    expect(runTurn).not.toHaveBeenCalled();
  });
});
