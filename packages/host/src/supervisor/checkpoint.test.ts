import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { commandGuardReason } from "../pool-guard-commands.js";
import {
  advanceGreenRatchet,
  createTurnCheckpoint,
  shouldSnapBackOnFailure,
  snapBackToGreen,
  undoTurnToCheckpoint,
} from "./checkpoint.js";
import { inspectAndRestoreDeletions } from "./deletions.js";

const tempRepos: string[] = [];

function makeTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-cp-test-"));
  tempRepos.push(dir);
  execFileSync("git", ["init"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@iris.local"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: dir });
  const bigContent = Array.from({ length: 40 }, (_, i) => `export const line${i} = ${i};`).join(
    "\n",
  );
  writeFileSync(join(dir, "core.ts"), bigContent, "utf8");
  writeFileSync(join(dir, "keep.ts"), "export const keep = true;\n", "utf8");
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", ["commit", "-m", "initial"], { cwd: dir });
  return dir;
}

afterEach(() => {
  while (tempRepos.length > 0) {
    const dir = tempRepos.pop()!;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe("Per-turn git restore points, green ratchet, and deletion guard (#99)", () => {
  it("captures base + green refs without touching real .git/index, snaps back to green with tombstone, and undoes turn to base", async () => {
    const repo = makeTempRepo();
    // Stage a real user file in .git/index before turn starts to prove index is untouched
    writeFileSync(join(repo, "staged-user.ts"), "export const user = 1;\n", "utf8");
    execFileSync("git", ["add", "staged-user.ts"], { cwd: repo });
    const indexBefore = execFileSync("git", ["diff", "--cached", "--name-only"], { cwd: repo })
      .toString()
      .trim();
    expect(indexBefore).toBe("staged-user.ts");

    const cp = await createTurnCheckpoint(repo, "turn-42");
    expect(cp).not.toBeNull();
    // Real .git/index still has staged-user.ts!
    const indexAfterCreate = execFileSync("git", ["diff", "--cached", "--name-only"], { cwd: repo })
      .toString()
      .trim();
    expect(indexAfterCreate).toBe("staged-user.ts");

    // Step 1: valid edit passes verify -> advance green ratchet
    writeFileSync(
      join(repo, "keep.ts"),
      "export const keep = true;\nexport const added = 2;\n",
      "utf8",
    );
    expect(await advanceGreenRatchet(cp!)).toBe(true);
    expect(cp!.ratchetAdvances).toBe(1);

    // Step 2..4: spiral of broken edits + stray untracked file
    expect(shouldSnapBackOnFailure({ consecutiveFailures: 3, step: 1 })).toBe(false);
    expect(shouldSnapBackOnFailure({ consecutiveFailures: 3, step: 4 })).toBe(true);
    writeFileSync(join(repo, "keep.ts"), "BROKEN SYNTAX {{{{\n", "utf8");
    writeFileSync(join(repo, "stray-bad.ts"), "oops\n", "utf8");

    const tombstone = await snapBackToGreen(cp!, "pnpm test failed 3x on keep.ts");
    expect(tombstone).toContain("dead-end reverted");
    expect(readFileSync(join(repo, "keep.ts"), "utf8")).toContain("export const added = 2;");
    expect(existsSync(join(repo, "stray-bad.ts"))).toBe(false);

    // 1-tap Undo Turn restores all the way back to pre-turn base!
    const undone = await undoTurnToCheckpoint(repo, "turn-42");
    expect(undone.ok).toBe(true);
    expect(readFileSync(join(repo, "keep.ts"), "utf8")).toBe("export const keep = true;\n");
    const indexAfterUndo = execFileSync("git", ["diff", "--cached", "--name-only"], { cwd: repo })
      .toString()
      .trim();
    expect(indexAfterUndo).toBe("staged-user.ts");
  }, 45_000);

  it("auto-restores unrequested deletions and >60% file shrinkage while honoring explicit delete prompts", async () => {
    const repo = makeTempRepo();
    const cp = await createTurnCheckpoint(repo, "turn-del");

    // Unrequested deletion + >60% truncation
    unlinkSync(join(repo, "keep.ts"));
    writeFileSync(join(repo, "core.ts"), "export const line0 = 0;\n", "utf8");

    const report = await inspectAndRestoreDeletions({
      repoRoot: repo,
      baseRef: cp!.baseRef,
      brief: "Add a helper function to utils.ts",
    });
    expect(report.restoredDeleted).toEqual(["keep.ts"]);
    expect(report.restoredShrunk.map((s) => s.path)).toEqual(["core.ts"]);
    expect(existsSync(join(repo, "keep.ts"))).toBe(true);
    expect(readFileSync(join(repo, "core.ts"), "utf8").split("\n").length).toBe(40);

    // Explicit delete request IS allowed
    unlinkSync(join(repo, "keep.ts"));
    const allowed = await inspectAndRestoreDeletions({
      repoRoot: repo,
      baseRef: cp!.baseRef,
      brief: "Delete keep.ts since it is no longer needed",
    });
    expect(allowed.restoredDeleted).toEqual([]);
    expect(existsSync(join(repo, "keep.ts"))).toBe(false);
    // This test runs several git commands. Under the full suite's load they once went past the default 15 s limit (the
    // whole file passes in about 4 s alone), so it gets the same limit as the test above it.
  }, 45_000);

  it("blocks destructive git -C flags, branch -D, and wildcard deletions in commandGuardReason", () => {
    const protectedSet = new Set(["core.ts"]);
    expect(commandGuardReason("git -C packages/host checkout -- .", protectedSet)).toContain(
      "Refused: git",
    );
    expect(commandGuardReason("git branch -D feature", protectedSet)).toContain("Refused: git");
    expect(commandGuardReason("rm *.ts", protectedSet)).toContain("wildcard");
    expect(commandGuardReason("Remove-Item src/*", protectedSet)).toContain("wildcard");
    expect(commandGuardReason("git status --short", protectedSet)).toBeNull();
  });
});
