import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const control = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "control.ts"), "utf8");

describe("coding path reliability contracts", () => {
  it("mid-run tier shifts use the route's start tier as floor (not hardcoded savings)", () => {
    expect(control).toMatch(/floor:\s*startTier/);
    expect(control).not.toMatch(/floor:\s*"savings"/);
  });

  it("CLI runStarted flips on the first ACP stream event, not before submit", () => {
    expect(control).toMatch(/stream:\s*\(event\)\s*=>\s*\{[\s\S]*?runStarted = true/);
    expect(control).not.toMatch(/runStarted = true;\s*\n\s*setPromptStage/);
  });

  it("rejects a second coding prompt while a turn is in flight (without clearing the active card)", () => {
    expect(control).toMatch(/reason:\s*"prompt_busy"/);
    expect(control).toMatch(/Do not broadcast turn_complete here/);
  });

  it("hard failures broadcast turn_complete so the phone can drop the run card", () => {
    expect(control).toMatch(/reason:\s*"leg_unconfirmed"[\s\S]*?type:\s*"turn_complete"/);
    expect(control).toMatch(/reason:\s*"claude_failed"[\s\S]*?type:\s*"turn_complete"/);
    expect(control).toMatch(/reason:\s*"no_available_leg"[\s\S]*?type:\s*"turn_complete"/);
  });

  it("ACP idle timeout failovers or errors via actionForCliTimeout", () => {
    expect(control).toMatch(/out\.stopReason === "timeout"/);
    expect(control).toMatch(/actionForCliTimeout\(ranTools\)/);
  });

  it("Stop / interrupt never toasts Reply ready for Claude, pool, or CLI", () => {
    expect(control).toMatch(/claudeStopped/);
    expect(control).toMatch(/poolStopped/);
    expect(control).toMatch(/out\.stopReason !== "cancelled"/);
  });

  it("the Claude and CLI routes record every text block of a turn, never a bare stop reason", () => {
    expect(control).toMatch(
      /recordedReply\(turnRecord\(streamedTexts, out\.texts\), out\.stopReason\)/,
    );
    expect(control).toMatch(/runtime: narratedRuntime\(createCliClaudeRuntime\(\), narration\)/);
    expect(control).toMatch(/recordedReply\(\[out\.text\],\s*out\.stopReason\)/);
    expect(control).not.toMatch(/finalText \|\| out\.stopReason/);
    expect(control).not.toMatch(/out\.text \|\| out\.stopReason/);
  });

  it("Stop marks the turn stopped, so the card drops at once and stays down after a reload", () => {
    expect(control).toMatch(/stoppedTurnSeq = turnSeq/);
    expect(control).toMatch(/stopRequested: stoppedTurnSeq === turnSeq/);
    expect(control).toMatch(/run_stopped", stillRunning: externalRunnerLabels/);
  });

  it("pool runStarted only flips on mutating edits/tools and failures persist + broadcast", () => {
    expect(control).toMatch(/Only mutating tools lock the pool run against model failover/);
    expect(control).toMatch(/reason:\s*"no_available_leg"[\s\S]*?rememberTurn/);
    expect(control).toMatch(/broadcast\(\{\s*\n\s*type:\s*"prompt_result"/);
  });
});
