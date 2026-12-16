import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { autoCommitVerifiedEdit } from "./pool-atomic.js";

let root = "";

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-autocommit-"));
  git("init", "-q");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Iris test");
  writeFileSync(join(root, "turn.txt"), "before\n");
  writeFileSync(join(root, "owner.txt"), "before\n");
  git("add", "-A");
  git("commit", "-q", "-m", "initial");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe("auto-commit of verified edits (A-055)", () => {
  it("commits only the files this turn changed, and leaves the owner's other changes uncommitted", async () => {
    writeFileSync(join(root, "turn.txt"), "after\n");
    writeFileSync(join(root, "owner.txt"), "owner is editing this\n");

    const res = await autoCommitVerifiedEdit(root, "fix: tidy turn file", ["turn.txt"]);

    expect(res.ok).toBe(true);
    const committed = git("show", "--name-only", "--format=", "HEAD").trim().split("\n");
    expect(committed).toEqual(["turn.txt"]);
    expect(git("log", "-1", "--format=%s")).toContain("fix: tidy turn file [iris-auto]");
    expect(readFileSync(join(root, "owner.txt"), "utf8")).toBe("owner is editing this\n");
    expect(git("status", "--porcelain")).toContain("owner.txt");
  }, 30_000);

  it("commits a deleted file that the turn removed", async () => {
    rmSync(join(root, "turn.txt"));
    const res = await autoCommitVerifiedEdit(root, "chore: remove file", ["turn.txt"]);
    expect(res.ok).toBe(true);
    expect(git("show", "--name-only", "--format=", "HEAD").trim()).toBe("turn.txt");
  }, 30_000);

  it("refuses to commit when it is not told which files changed, so it never sweeps up the whole repo", async () => {
    writeFileSync(join(root, "owner.txt"), "owner only\n");
    const res = await autoCommitVerifiedEdit(root, "chore: nothing", []);
    expect(res.ok).toBe(false);
    expect(res.message).toContain("changed no files");
    expect(git("log", "--oneline").trim().split("\n")).toHaveLength(1);
  }, 30_000);

  it("does not take a path that starts with a dash as a git option", async () => {
    const res = await autoCommitVerifiedEdit(root, "chore: x", ["--all"]);
    expect(res.ok).toBe(false);
    expect(git("log", "--oneline").trim().split("\n")).toHaveLength(1);
  }, 30_000);
});
