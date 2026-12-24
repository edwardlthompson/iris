import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCheckpoint, rewindToCheckpoint } from "./checkpoints.js";
import { captureWorktreeCommit, restoreWorktreeToRef } from "./supervisor/checkpoint.js";

// Rule R-03 (docs/IRIS_RULES.md): before a rewind or snap-back discards working-tree content, it keeps a recovery
// copy under refs/iris/recovery. Rule R-04: a restore never deletes git-ignored files.

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;
const GIT_ENV = {
  GIT_AUTHOR_NAME: "Iris Test",
  GIT_AUTHOR_EMAIL: "iris-test@example.invalid",
  GIT_COMMITTER_NAME: "Iris Test",
  GIT_COMMITTER_EMAIL: "iris-test@example.invalid",
};

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    env: { ...process.env, ...GIT_ENV },
    encoding: "utf8",
    windowsHide: true,
  }).trim();
}

/** A repo with one commit (a.txt = "one"), and a separate IRIS_HOME so checkpoint files never land in the repo. */
function makeRepo(): string {
  const home = mkdtempSync(join(tmpdir(), "iris-recovery-home-"));
  dirs.push(home);
  process.env.IRIS_HOME = home;
  const root = mkdtempSync(join(tmpdir(), "iris-recovery-repo-"));
  dirs.push(root);
  git(root, ["init", "-q"]);
  // Windows git may convert line endings on checkout; the content checks below need the bytes as written.
  git(root, ["config", "core.autocrlf", "false"]);
  writeFileSync(join(root, "a.txt"), "one\n");
  git(root, ["add", "a.txt"]);
  git(root, ["commit", "-q", "-m", "init"]);
  return root;
}

function recoveryRefs(root: string): string[] {
  return git(root, ["for-each-ref", "--format=%(refname)", "refs/iris/recovery"])
    .split(/\r?\n/)
    .filter(Boolean);
}

describe("rewind and snap-back keep the owner's work recoverable", () => {
  it("rewind keeps the uncommitted tracked change that it discards", async () => {
    const root = makeRepo();
    const cp = await createCheckpoint("before the change", root);
    expect(cp).not.toBeNull();
    writeFileSync(join(root, "a.txt"), "two, uncommitted\n");

    const result = await rewindToCheckpoint(cp!.id, root);

    expect(result.ok).toBe(true);
    expect(readFileSync(join(root, "a.txt"), "utf8")).toBe("one\n");
    const refs = recoveryRefs(root);
    expect(refs, "the discarded change has no recovery ref").toHaveLength(1);
    expect(git(root, ["show", `${refs[0]}:a.txt`])).toBe("two, uncommitted");
    expect(result.recoveryRef).toBe(refs[0]);
  });

  it("snap-back keeps the owner's untracked file before it deletes files the target lacks", async () => {
    const root = makeRepo();
    const base = await captureWorktreeCommit(root, "base");
    expect(base).toBeTruthy();
    writeFileSync(join(root, "run-output.txt"), "made by the run\n");
    writeFileSync(join(root, "owner-notes.txt"), "the owner's own note\n");

    const ok = await restoreWorktreeToRef(root, base!);

    expect(ok).toBe(true);
    expect(existsSync(join(root, "run-output.txt"))).toBe(false);
    const refs = recoveryRefs(root);
    expect(refs, "no recovery snapshot was taken before the deletions").not.toHaveLength(0);
    const kept = refs.map((ref) => {
      try {
        return git(root, ["show", `${ref}:owner-notes.txt`]);
      } catch {
        return null;
      }
    });
    expect(kept).toContain("the owner's own note");
  });

  it("snap-back never deletes git-ignored files", async () => {
    const root = makeRepo();
    writeFileSync(join(root, ".gitignore"), "secret.env\nnode_modules/\n");
    git(root, ["add", ".gitignore"]);
    git(root, ["commit", "-q", "-m", "ignore rules"]);
    const base = await captureWorktreeCommit(root, "base");
    writeFileSync(join(root, "secret.env"), "TOKEN=kept\n");
    mkdirSync(join(root, "node_modules"), { recursive: true });
    writeFileSync(join(root, "node_modules", "keep.txt"), "a dependency\n");

    expect(await restoreWorktreeToRef(root, base!)).toBe(true);

    expect(readFileSync(join(root, "secret.env"), "utf8")).toBe("TOKEN=kept\n");
    expect(existsSync(join(root, "node_modules", "keep.txt"))).toBe(true);
  }, 45_000);
});
