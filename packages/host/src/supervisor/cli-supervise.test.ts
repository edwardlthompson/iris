import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_CLI_SUPERVISOR_ROUNDS, runSupervisedCliTurn } from "./cli-supervise.js";
import { SystemOneClient } from "./systemone.js";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    try {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe("Supervised CLI legs: restore points, verify, Adversary, Turbo decider, and 4-round cap (#104)", () => {
  it("continues same ACP session across Turbo question -> auto-verify failure -> Adversary TODO catch -> clean pass", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-cli-sup-"));
    tempDirs.push(repo);
    execFileSync("git", ["init"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "t@iris.local"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Iris"], { cwd: repo });
    writeFileSync(join(repo, "AGENT.md"), "FOSS MIT only.\n", "utf8");
    writeFileSync(join(repo, "feat.ts"), "export const x = 1;\n", "utf8");
    execFileSync("git", ["add", "."], { cwd: repo });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repo });

    const promptsSeen: string[] = [];
    let verifyPass = false;

    const client = new SystemOneClient({
      apiKey: "jev-key",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            answers: {
              needs_human: { probability: 0.05 },
              best_choice: {
                value: "Apply recommended FOSS-clean approach and verify",
                confidence: 0.92,
              },
              r1_met: { probability: 0.95 },
            },
          }),
          { status: 200 },
        )) as typeof fetch,
    });

    const out = await runSupervisedCliTurn({
      legId: "claude",
      authorModel: "claude-sonnet-5-5",
      level: "turbo",
      prompt: "Update feat.ts to export y = 2 and ensure tests pass",
      cwd: repo,
      jevApiKey: "jev-key",
      systemOne: client,
      verify: async () => ({
        ran: true,
        ok: verifyPass,
        command: "pnpm test",
        output: verifyPass ? "1 passed" : "FAIL feat.test.ts",
      }),
      runRound: async (roundPrompt, roundIdx) => {
        const base = {
          stopReason: "end_turn",
          sessionId: "sess-1",
          forked: false,
          canFork: true,
          usage: null,
          configErrors: [],
          permissions: [],
          quota: null,
          mediaSkipped: [],
          agent: { name: "claude", version: "1.0" },
          lastMessageId: "msg-1",
        };
        promptsSeen.push(roundPrompt);
        if (roundIdx === 0) {
          // Round 0: CLI leg asks a passive engineering question
          return { ...base, text: "Should I proceed with adding y = 2?", resumed: false };
        }
        if (roundIdx === 1) {
          // Round 1: edits file, but verify fails
          writeFileSync(
            join(repo, "feat.ts"),
            "export const x = 1;\nexport const y = 2;\n// TODO remove stub\n",
            "utf8",
          );
          return { ...base, text: "Added y = 2.", resumed: true };
        }
        if (roundIdx === 2) {
          // Round 2: verify passes, but Adversary catches the TODO stub!
          verifyPass = true;
          return { ...base, text: "Fixed test.", resumed: true };
        }
        // Round 3: removes TODO stub -> clean pass!
        writeFileSync(join(repo, "feat.ts"), "export const x = 1;\nexport const y = 2;\n", "utf8");
        return { ...base, text: "Completed cleanly.", resumed: true };
      },
    });

    expect(out.roundsRun).toBe(MAX_CLI_SUPERVISOR_ROUNDS);
    expect(promptsSeen[1]).toContain("Turbo Decider");
    expect(promptsSeen[2]).toContain("Auto-verification (pnpm test) failed");
    expect(promptsSeen[3]).toContain("Cross-Model Adversary");
    expect(readFileSync(join(repo, "feat.ts"), "utf8")).not.toContain("TODO");
  }, 45_000);
});
