import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createLedgerWorktree, removeLedgerWorktree } from "./ledger-worktree.js";

function initTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-ldg-wt-"));
  execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
  execFileSync("git", ["config", "user.email", "test@example.com"], {
    cwd: dir,
    windowsHide: true,
  });
  execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: dir, windowsHide: true });
  writeFileSync(join(dir, "README.md"), "init\n", "utf8");
  execFileSync("git", ["add", "README.md"], { cwd: dir, windowsHide: true });
  execFileSync("git", ["commit", "-m", "init"], { cwd: dir, windowsHide: true });
  return dir;
}

describe("ledger task-to-worktree lifecycle (S93-13 / agent-orchestrator Apache-2.0)", () => {
  it("creates a branch and worktree for a row and removes both on row delete", async () => {
    const repo = initTempRepo();
    const wtRoot = mkdtempSync(join(tmpdir(), "iris-ldg-wt-out-"));
    try {
      const spec = await createLedgerWorktree("ldg_42ab", repo, { worktreeRoot: wtRoot });
      expect(spec.branch).toBe("ledger/ldg_42ab");
      expect(existsSync(spec.worktreePath)).toBe(true);
      const branchesBefore = execFileSync("git", ["branch", "--list", spec.branch], {
        cwd: repo,
        encoding: "utf8",
        windowsHide: true,
      });
      expect(branchesBefore).toContain("ledger/ldg_42ab");

      const removed = await removeLedgerWorktree(spec, repo);
      expect(removed).toEqual({ worktreeRemoved: true, branchDeleted: true });
      expect(existsSync(spec.worktreePath)).toBe(false);
      const branchesAfter = execFileSync("git", ["branch", "--list", spec.branch], {
        cwd: repo,
        encoding: "utf8",
        windowsHide: true,
      });
      expect(branchesAfter.trim()).toBe("");
    } finally {
      rmSync(wtRoot, { recursive: true, force: true });
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
