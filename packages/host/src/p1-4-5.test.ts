import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { pickAdversarialReviewer, runAdversarialReview, runBestOfNRace } from "./pool-best-of-n.js";
import { resolveBrowserTakeover, waitForHumanTakeover } from "./pool-browser.js";

describe("P1-4 and P1-5 adversarial review, best-of-N race, and browser takeover", () => {
  it("picks a distinct adversarial reviewer and evaluates diffs", async () => {
    const reviewer = pickAdversarialReviewer("venice/claude-opus-5-5");
    expect(reviewer).not.toBe("venice/claude-opus-5-5");

    const res = await runAdversarialReview({
      authorModel: "venice/claude-opus-5-5",
      diff: "+const token = req.query.token;",
      callReviewer: async (model) => `APPROVED: reviewed by ${model}`,
    });
    expect(res.approved).toBe(true);
    expect(res.reviewerModel).toBe(reviewer);
  });

  it("races candidates on isolated worktrees and picks the passing winner", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-bon-"));
    try {
      execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
      execFileSync("git", ["config", "user.email", "test@iris.local"], {
        cwd: dir,
        windowsHide: true,
      });
      execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: dir, windowsHide: true });
      writeFileSync(join(dir, "val.txt"), "0\n", "utf8");
      execFileSync("git", ["add", "-A"], { cwd: dir, windowsHide: true });
      execFileSync("git", ["commit", "-m", "init"], { cwd: dir, windowsHide: true });

      const race = await runBestOfNRace({
        repoRoot: dir,
        models: ["model-fail", "model-win"],
        prompt: "set val to 1",
        testCommand:
          "node -e \"process.exit(require('fs').readFileSync('val.txt','utf8').trim()==='1'?0:1)\"",
        runCandidate: async (model, wtPath) => {
          writeFileSync(join(wtPath, "val.txt"), model === "model-win" ? "1\n" : "2\n", "utf8");
          return { text: `done by ${model}` };
        },
      });
      expect(race.winner?.model).toBe("model-win");
      expect(race.winner?.testsPassed).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("pauses and resolves browser Human Takeover", async () => {
    const wait = waitForHumanTakeover(5_000);
    expect(resolveBrowserTakeover()).toBe(true);
    expect(await wait).toBe(true);
    expect(resolveBrowserTakeover()).toBe(false);
  });
});
