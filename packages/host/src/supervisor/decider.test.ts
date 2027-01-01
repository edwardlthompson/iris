import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { evaluateTurnCompletion, isContextualHumanGate } from "../pool-agent-intel.js";
import { createTurnCheckpoint } from "./checkpoint.js";
import { decideUserQuestion, overruleTurboDecision, readTurboDecisions } from "./decider.js";
import { SystemOneClient } from "./systemone.js";

const tempDirs: string[] = [];
const prevIrisHome = process.env.IRIS_HOME;

afterEach(() => {
  if (prevIrisHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = prevIrisHome;
  while (tempDirs.length > 0) {
    try {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe("Structured ask_user + Turbo autonomous decider (#103)", () => {
  it("fixes the src/billing.ts & login.tsx false positive so Turbo never stops on file path mentions", () => {
    expect(
      isContextualHumanGate("Updated src/billing.ts and login.tsx. Shall I proceed with tests?"),
    ).toBe(false);
    const completion = evaluateTurnCompletion({
      replyText:
        "I inspected src/billing.ts and auth/oauth-handler.ts. Would you like me to apply the fix?",
      modifiedCount: 0,
      ranVerifyCmd: false,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(completion.action).toBe("nudge");

    // True external interactive human gate IS respected
    expect(
      isContextualHumanGate("Blocked by interactive 2FA challenge: please enter your 2FA code."),
    ).toBe(true);
    const blocked = evaluateTurnCompletion({
      replyText: "Waiting for your live OAuth approval in browser. Let me know once complete.",
      modifiedCount: 0,
      ranVerifyCmd: false,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(blocked.action).toBe("accept");
  });

  it("answers engineering choices autonomously from AGENT.md, logs JSONL, and supports 1-tap overrule from checkpoint", async () => {
    const irisHome = mkdtempSync(join(tmpdir(), "iris-home-dec-"));
    const repo = mkdtempSync(join(tmpdir(), "iris-repo-dec-"));
    tempDirs.push(irisHome, repo);
    process.env.IRIS_HOME = irisHome;

    execFileSync("git", ["init"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "t@iris.local"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Iris"], { cwd: repo });
    writeFileSync(
      join(repo, "AGENT.md"),
      "Pure FOSS MIT only; never add proprietary SDKs.\n",
      "utf8",
    );
    writeFileSync(join(repo, "app.ts"), "export const mode = 'initial';\n", "utf8");
    execFileSync("git", ["add", "."], { cwd: repo });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repo });

    const cp = await createTurnCheckpoint(repo, "turn-dec-1");
    writeFileSync(join(repo, "app.ts"), "export const mode = 'sqlite';\n", "utf8");

    const client = new SystemOneClient({
      apiKey: "jev-key",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            answers: {
              needs_human: { probability: 0.08 },
              best_choice: { value: "Use FOSS SQLite local store", confidence: 0.94 },
            },
          }),
          { status: 200 },
        )) as typeof fetch,
    });

    const decided = await decideUserQuestion({
      repoRoot: repo,
      turnId: cp!.turnId,
      question: "Which storage adapter should we use?",
      choices: ["Use FOSS SQLite local store", "Use proprietary cloud SDK"],
      turbo: true,
      systemOne: client,
    });

    expect(decided.answeredBy).toBe("turbo_decider");
    expect(decided.chosen).toBe("Use FOSS SQLite local store");
    expect(readTurboDecisions(5)).toHaveLength(1);

    // Overrule rewinds worktree back to cp.baseRef and builds the override rerun prompt!
    const overruled = await overruleTurboDecision({
      decisionId: decided.record!.id,
      newChoice: "Use JSONL file store",
      originalPrompt: "Add local storage adapter",
    });
    expect(overruled.ok).toBe(true);
    expect(overruled.rerunPrompt).toContain('Use "Use JSONL file store"');
    expect(readFileSync(join(repo, "app.ts"), "utf8")).toContain("initial");
  });
});
