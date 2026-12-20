import { describe, expect, it } from "vitest";
import { resetClaudeTurnForTests, runClaudeTurn, steerClaudeTurn } from "./claude-turn.js";

describe("a Claude Code turn's usage", () => {
  it("adds up the tokens of every run in a steered turn", async () => {
    resetClaudeTurnForTests();
    let calls = 0;
    const run = await runClaudeTurn(
      "first",
      async () => {
        calls += 1;
        if (calls === 1) steerClaudeTurn("second");
        return {
          stopReason: "end_turn",
          sessionId: "s1",
          texts: [`reply ${calls}`],
          usage: { inputTokens: 100 * calls, outputTokens: 10 * calls },
        };
      },
      () => false,
    );
    expect(calls).toBe(2);
    expect(run.usage).toEqual({ inputTokens: 300, outputTokens: 30 });
    expect(run.texts).toEqual(["reply 2"]);
  });

  it("leaves usage out when no run reports it", async () => {
    resetClaudeTurnForTests();
    const run = await runClaudeTurn(
      "hi",
      async () => ({ stopReason: "end_turn", texts: ["ok"] }),
      () => false,
    );
    expect(run.usage).toBeUndefined();
  });
});
