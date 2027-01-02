import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  WORKTREE_IDLE_MS,
  applyWorktreeCleanup,
  isIrisWorktreePath,
  planWorktreeCleanup,
  withTempWorktree,
} from "./pool-worktree.js";

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim();

const same = (a: string, b: string): boolean =>
  resolve(a).toLowerCase() === resolve(b).toLowerCase();

/** A time far enough ahead that the idle window has passed for any worktree made in a test. */
const LATER = (): number => Date.now() + 2 * WORKTREE_IDLE_MS;

describe("worktree lifecycle (STR-06, WT-1, WT-2)", () => {
  let repo: string;
  let made: string[];

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "iris-wtrepo-"));
    made = [];
    git(repo, ["init", "-q"]);
    writeFileSync(join(repo, "README.md"), "base\n", "utf8");
    writeFileSync(join(repo, ".gitignore"), "cache/\n", "utf8");
    git(repo, ["add", "-A"]);
    git(repo, [
      "-c",
      "user.name=Iris Test",
      "-c",
      "user.email=iris-test@example.invalid",
      "commit",
      "-q",
      "-m",
      "base",
    ]);
  });

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
  });

  /** A temp worktree named the way withTempWorktree names its folders, detached at HEAD. */
  function addIrisWorktree(): string {
    const dir = mkdtempSync(join(tmpdir(), "iris-wt-"));
    git(repo, ["worktree", "add", "--detach", dir, "HEAD"]);
    made.push(dir);
    return dir;
  }

  function verdictFor(
    plan: { verdicts: Array<{ path: string; action: string; reason: string }> },
    dir: string,
  ) {
    return plan.verdicts.find((v) => same(v.path, dir));
  }

  it("removes a clean, idle Iris worktree whose commits are already in the main branch", async () => {
    const clean = addIrisWorktree();
    const plan = await planWorktreeCleanup({ root: repo, now: LATER() });
    const v = verdictFor(plan, clean);
    expect(v?.action).toBe("remove");
  });

  it("keeps a worktree with a changed tracked file", async () => {
    const dirty = addIrisWorktree();
    writeFileSync(join(dirty, "README.md"), "changed\n", "utf8");
    expect(verdictFor(await planWorktreeCleanup({ root: repo, now: LATER() }), dirty)?.action).toBe(
      "keep",
    );
  });

  it("keeps a worktree with an untracked file", async () => {
    const dirty = addIrisWorktree();
    writeFileSync(join(dirty, "notes.txt"), "not committed\n", "utf8");
    expect(
      verdictFor(await planWorktreeCleanup({ root: repo, now: LATER() }), dirty)?.reason,
    ).toMatch(/changed, untracked or ignored/);
  });

  it("keeps a worktree with an ignored file, which may hold work", async () => {
    const dirty = addIrisWorktree();
    mkdirSync(join(dirty, "cache"));
    writeFileSync(join(dirty, "cache", "state.bin"), "kept\n", "utf8");
    expect(verdictFor(await planWorktreeCleanup({ root: repo, now: LATER() }), dirty)?.action).toBe(
      "keep",
    );
  });

  it("keeps a worktree whose commit the main branch does not have", async () => {
    const ahead = addIrisWorktree();
    writeFileSync(join(ahead, "README.md"), "only on the worktree\n", "utf8");
    git(ahead, [
      "-c",
      "user.name=Iris Test",
      "-c",
      "user.email=iris-test@example.invalid",
      "commit",
      "-q",
      "-am",
      "ahead",
    ]);
    expect(
      verdictFor(await planWorktreeCleanup({ root: repo, now: LATER() }), ahead)?.reason,
    ).toMatch(/does not have/);
  });

  it("keeps a worktree a run is using, and one used within the idle window", async () => {
    const clean = addIrisWorktree();
    const inUse = await planWorktreeCleanup({ root: repo, now: LATER(), activePaths: [clean] });
    expect(verdictFor(inUse, clean)?.reason).toBe("a run is using it");
    const recent = await planWorktreeCleanup({ root: repo });
    expect(verdictFor(recent, clean)?.reason).toBe("used within the idle window");
  });

  it("never plans the main worktree or a folder Iris did not make", async () => {
    addIrisWorktree();
    const other = mkdtempSync(join(tmpdir(), "other-wt-"));
    made.push(other);
    git(repo, ["worktree", "add", "--detach", other, "HEAD"]);
    const plan = await planWorktreeCleanup({ root: repo, now: LATER() });
    expect(plan.verdicts.some((v) => same(v.path, repo))).toBe(false);
    expect(plan.verdicts.some((v) => same(v.path, other))).toBe(false);
    git(repo, ["worktree", "remove", "--force", other]);
  });

  it("removes only the planned worktrees, and git refuses one that changed after the plan", async () => {
    const clean = addIrisWorktree();
    const stale = addIrisWorktree();
    const plan = await planWorktreeCleanup({ root: repo, now: LATER() });
    expect(verdictFor(plan, clean)?.action).toBe("remove");
    expect(verdictFor(plan, stale)?.action).toBe("remove");
    // The plan said the second one was clean. It is not any more.
    writeFileSync(join(stale, "late.txt"), "written after the plan\n", "utf8");

    const result = await applyWorktreeCleanup(plan);
    expect(result.removed.some((p) => same(p, clean))).toBe(true);
    expect(result.failed.some((f) => same(f.path, stale))).toBe(true);
    expect(existsSync(clean)).toBe(false);
    expect(existsSync(join(stale, "late.txt"))).toBe(true);
  });

  it("owns only temp worktrees named for Iris, and folders under .iris-worktrees", () => {
    expect(isIrisWorktreePath(join(tmpdir(), "iris-wt-abc123"), repo)).toBe(true);
    expect(isIrisWorktreePath(join(tmpdir(), "other-abc123"), repo)).toBe(false);
    expect(isIrisWorktreePath(join(repo, ".iris-worktrees", "run-1"), repo)).toBe(true);
    expect(isIrisWorktreePath(join(repo, "src"), repo)).toBe(false);
  });

  it("keeps a new file's content in the diff that withTempWorktree returns (WT-2)", async () => {
    const out = await withTempWorktree(async (dir) => {
      writeFileSync(join(dir, "notes.txt"), "a new note\n", "utf8");
      writeFileSync(join(dir, "README.md"), "base\nchanged\n", "utf8");
      return "done";
    }, repo);
    expect(out.result).toBe("done");
    expect(out.diff).toContain("+a new note");
    expect(out.diff).toContain("+changed");
    expect(out.changedFiles).toEqual(expect.arrayContaining(["notes.txt", "README.md"]));
  });
});
