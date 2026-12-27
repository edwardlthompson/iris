import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commitRepoChanges } from "./diff-review.js";
import { autoCommitVerifiedEdit, runGitHelper } from "./pool-atomic.js";

const TRAILER = "Co-Authored-By: Iris <noreply@iris.local>";

/** A throwaway repository with one commit and one uncommitted edit. */
function repoWithEdit(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-trailer-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, windowsHide: true, stdio: "pipe" });
  git("init", "-q");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Iris Test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(dir, "a.txt"), "one\n");
  git("add", "-A");
  git("commit", "-q", "-m", "chore: start");
  writeFileSync(join(dir, "a.txt"), "two\n");
  return dir;
}

const lastBody = (dir: string): string =>
  execFileSync("git", ["log", "-1", "--format=%B"], { cwd: dir, windowsHide: true }).toString();
const lastSubject = (dir: string): string =>
  execFileSync("git", ["log", "-1", "--format=%s"], { cwd: dir, windowsHide: true })
    .toString()
    .trim();

describe("commits Iris makes carry the Iris co-author line", () => {
  it("the diff review commit writes the trailer and reports Iris as a co-author", async () => {
    const dir = repoWithEdit();
    const res = await commitRepoChanges("feat: update a.txt", dir);
    expect(res.ok).toBe(true);
    expect(lastBody(dir)).toContain(TRAILER);
    expect(res.coAuthors).toEqual(["Iris"]);
  });

  it("the pool commit writes the trailer once", async () => {
    const dir = repoWithEdit();
    await runGitHelper("commit", { message: "fix: update a.txt" }, dir);
    const body = lastBody(dir);
    expect(body).toContain(TRAILER);
    expect(body.split(TRAILER).length - 1).toBe(1);
  });

  it("the pool auto-commit keeps its [iris-auto] subject and writes the trailer", async () => {
    const dir = repoWithEdit();
    const res = await autoCommitVerifiedEdit(dir, "chore: verified Iris edit", ["a.txt"]);
    expect(res.ok).toBe(true);
    expect(lastSubject(dir)).toBe("chore: verified Iris edit [iris-auto]");
    expect(lastBody(dir)).toContain(TRAILER);
  });
});
