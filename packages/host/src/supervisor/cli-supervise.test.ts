import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_CLI_BOARD_STALLS,
  MAX_CLI_SUPERVISOR_ROUNDS,
  runSupervisedCliTurn,
} from "./cli-supervise.js";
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

  it("keeps continuing an ACP Build Plan turn past 4 rounds while open [AGENT] rows decrease", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-cli-bp-"));
    tempDirs.push(repo);
    execFileSync("git", ["init"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "t@iris.local"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Iris"], { cwd: repo });
    writeFileSync(join(repo, "AGENT.md"), "FOSS MIT only.\n", "utf8");
    const promptsSeen: string[] = [];
    const board = join(repo, "BUILD_PLAN.md");
    writeFileSync(
      board,
      "- 🔲 [AGENT][LOCAL] Row 1\n- 🔲 [AGENT][LOCAL] Row 2\n- 🔲 [AGENT][LOCAL] Row 3\n- 🔲 [AGENT][LOCAL] Row 4\n- 🔲 [AGENT][LOCAL] Row 5\n",
      "utf8",
    );
    execFileSync("git", ["add", "."], { cwd: repo });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repo });
    let left = 5;
    const out = await runSupervisedCliTurn({
      legId: "antigravity",
      level: "turbo",
      rawPrompt: "Complete all open items on BUILD_PLAN.md",
      prompt: "Complete all open items on BUILD_PLAN.md",
      cwd: repo,
      verify: async () => ({ ran: false, ok: true, command: null, output: "" }),
      runRound: async (roundPrompt) => {
        promptsSeen.push(roundPrompt);
        left -= 1;
        const rows = Array.from(
          { length: 5 },
          (_, i) => `- ${i < 5 - left ? "✅" : "🔲"} [AGENT][LOCAL] Row ${i + 1}`,
        ).join("\n");
        writeFileSync(board, `${rows}\n`, "utf8");
        return {
          text: `Closed row (${left} left).`,
          stopReason: "end_turn",
          sessionId: "s-bp",
          resumed: promptsSeen.length > 1,
          forked: false,
          canFork: false,
          usage: null,
          configErrors: [],
          permissions: [],
          quota: null,
          mediaSkipped: [],
          agent: { name: "antigravity", version: "1.0" },
          lastMessageId: `msg-${promptsSeen.length}`,
        };
      },
    });
    expect(out.roundsRun).toBe(5);
    expect(promptsSeen[4]).toContain("1 open [AGENT] item(s) remain");
  }, 45_000);

  it("does NOT stall while code files change even if open [AGENT] rows stay flat, and stops only after MAX_CLI_BOARD_STALLS idle rounds", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-cli-prog-"));
    tempDirs.push(repo);
    execFileSync("git", ["init"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "t@iris.local"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Iris"], { cwd: repo });
    writeFileSync(join(repo, "AGENT.md"), "FOSS MIT only.\n", "utf8");
    writeFileSync(join(repo, "work.ts"), "export const v = 0;\n", "utf8");
    writeFileSync(join(repo, "BUILD_PLAN.md"), "- 🔲 [AGENT] Big multi-round feature\n", "utf8");
    execFileSync("git", ["add", "."], { cwd: repo });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repo });

    let round = 0;
    const out = await runSupervisedCliTurn({
      legId: "antigravity",
      level: "turbo",
      rawPrompt: "Complete all open items on BUILD_PLAN.md",
      prompt: "Complete all open items on BUILD_PLAN.md",
      cwd: repo,
      verify: async () => ({ ran: false, ok: true, command: null, output: "" }),
      runRound: async () => {
        round += 1;
        // Rounds 1..4 edit code without flipping the checkbox yet (e.g. Gradle still running).
        if (round <= 4) {
          writeFileSync(join(repo, "work.ts"), `export const v = ${round};\n`, "utf8");
        }
        return {
          text: `Round ${round}`,
          stopReason: "end_turn",
          sessionId: "s-prog",
          resumed: round > 1,
          forked: false,
          canFork: false,
          usage: null,
          configErrors: [],
          permissions: [],
          quota: null,
          mediaSkipped: [],
          agent: { name: "antigravity", version: "1.0" },
          lastMessageId: `m-${round}`,
        };
      },
    });
    // 4 code-progress rounds + MAX_CLI_BOARD_STALLS truly idle rounds before stopping.
    expect(out.roundsRun).toBe(4 + MAX_CLI_BOARD_STALLS);
  }, 60_000);
});
