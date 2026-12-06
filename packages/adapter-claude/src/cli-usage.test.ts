import { describe, expect, it } from "vitest";
import {
  claudeCliUsage,
  leftFromUsedPct,
  parseClaudeCliUsageText,
  usageTextFromCliOutput,
} from "./cli-usage.js";

const SAMPLE = `You are currently using your subscription to power your Claude Code usage

Current session: 60% used · resets Aug 10 at 8:59pm (Asia/Seoul)
Current week (all models): 96% used · resets Aug 13 at 7:59am (Asia/Seoul)
Current week (Fable): 100% used · resets Aug 13 at 8am (Asia/Seoul)

Last 24h · 507 requests · 126 sessions
Last 7d · 5073 requests · 818 sessions`;

describe("claude CLI /usage parse", () => {
  it("turns percent-used into remaining share", () => {
    expect(leftFromUsedPct(60)).toBe(40);
    expect(leftFromUsedPct(0)).toBe(100);
    expect(leftFromUsedPct(100)).toBe(0);
  });

  it("reads session and all-models week from the CLI prose", () => {
    const snap = parseClaudeCliUsageText(SAMPLE, 1_700_000_000_000);
    expect(snap).toMatchObject({
      sessionLeft: 40,
      weekLeft: 4,
      reset5h: null,
      reset7d: null,
      fetchedAt: 1_700_000_000_000,
    });
  });

  it("pulls the result field out of --output-format json", () => {
    expect(usageTextFromCliOutput(JSON.stringify({ result: SAMPLE, num_turns: 0 }))).toContain(
      "Current session",
    );
    expect(usageTextFromCliOutput(SAMPLE)).toContain("Current session");
  });

  it("returns null when the report has no usage lines", () => {
    expect(parseClaudeCliUsageText("hello")).toBeNull();
  });

  it("asks the CLI and parses the JSON envelope", async () => {
    const reading = await claudeCliUsage({
      now: 42,
      command: "claude",
      run: async () => ({
        stdout: JSON.stringify({ result: SAMPLE, total_cost_usd: 0 }),
        stderr: "",
      }),
    });
    expect(reading).toMatchObject({ sessionLeft: 40, weekLeft: 4, fetchedAt: 42 });
  });

  it("returns null when the CLI cannot run", async () => {
    expect(
      await claudeCliUsage({
        run: async () => {
          throw new Error("not found");
        },
      }),
    ).toBeNull();
  });
});
