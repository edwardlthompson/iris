import { beforeEach, describe, expect, it, vi } from "vitest";

const runCliPrompt = vi.fn();
const resolveCliSpec = vi.fn();

vi.mock("./cli-leg-prompt.js", () => ({ runCliPrompt: (...a: unknown[]) => runCliPrompt(...a) }));
vi.mock("./cli-leg-registry.js", () => ({
  resolveCliSpec: (...a: unknown[]) => resolveCliSpec(...a),
}));
vi.mock("./cli-leg-shared.js", () => ({ cliLegReadiness: {} }));

const NOTICE =
  "Profiling all 36 local repositories in read-only mode. Once they are collected, I will search for news.\n\n⚠ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 74h30m6s.";

describe("the CLI fallback and quota notices", () => {
  beforeEach(() => {
    vi.resetModules();
    runCliPrompt.mockReset();
    resolveCliSpec.mockReset();
    resolveCliSpec.mockResolvedValue({ id: "antigravity" });
  });

  it("does not take a quota notice as the answer, and holds that leg", async () => {
    runCliPrompt.mockResolvedValue({ stopReason: "end_turn", text: NOTICE, usage: {} });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const attempts: Array<{ model: string; ok: boolean }> = [];
    const out = await tryBotCliFallback({
      botId: "b1",
      prompt: "news",
      cwd: "C:/tmp",
      level: "ask",
      askPhone: async () => false,
      onAttempt: (a) => attempts.push(a),
    });
    expect(out).toBeNull();
    expect(attempts.some((a) => a.model === "antigravity/cli" && a.ok === false)).toBe(true);
    expect(attempts.some((a) => a.ok === true)).toBe(false);
  });

  it("skips a leg that is still held on its next call", async () => {
    runCliPrompt.mockResolvedValue({ stopReason: "end_turn", text: NOTICE, usage: {} });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const args = {
      botId: "b1",
      prompt: "news",
      cwd: "C:/tmp",
      level: "ask" as const,
      askPhone: async () => false,
    };
    await tryBotCliFallback(args);
    const callsAfterFirst = runCliPrompt.mock.calls.length;
    await tryBotCliFallback(args);
    expect(runCliPrompt.mock.calls.length).toBe(callsAfterFirst);
  });

  it("returns a real answer from a leg", async () => {
    runCliPrompt.mockResolvedValue({
      stopReason: "end_turn",
      text: "Here is the briefing.",
      usage: {},
    });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const out = await tryBotCliFallback({
      botId: "b2",
      prompt: "news",
      cwd: "C:/tmp",
      level: "ask",
      askPhone: async () => false,
    });
    expect(out?.text).toBe("Here is the briefing.");
  });
});

describe("the ladder order for CLI legs", () => {
  const funded = {
    cursorLeft: 80,
    groups: {},
    claudeOn: false,
    antiOn: false,
    grokOn: false,
  };

  beforeEach(() => {
    vi.resetModules();
    runCliPrompt.mockReset();
    resolveCliSpec.mockReset();
    resolveCliSpec.mockImplementation(async (leg: string) => ({ id: leg }));
  });

  it("keeps the fixed order when no ladder inputs are set", async () => {
    const { botCliLegOrder } = await import("./bot-cli-fallback.js");
    expect(await botCliLegOrder("balanced")).toEqual(["antigravity", "cursor", "grok"]);
  });

  it("puts a funded leg from the ladder first, and keeps spent legs last rather than dropping them", async () => {
    const { botCliLegOrder, setBotLadderSource } = await import("./bot-cli-fallback.js");
    setBotLadderSource(async () => ({ quota: funded }));
    const order = await botCliLegOrder("balanced");
    expect(order[0]).toBe("cursor");
    expect(order.slice().sort()).toEqual(["antigravity", "cursor", "grok"]);
    expect(order).not.toContain("codex");
  });

  it("tries the ladder's first CLI leg first when the pool has already failed", async () => {
    const { tryBotCliFallback, setBotLadderSource } = await import("./bot-cli-fallback.js");
    setBotLadderSource(async () => ({ quota: funded }));
    runCliPrompt.mockResolvedValue({ stopReason: "end_turn", text: "From cursor.", usage: {} });
    const out = await tryBotCliFallback({
      botId: "b3",
      prompt: "news",
      cwd: "C:/tmp",
      level: "ask",
      tier: "balanced",
      askPhone: async () => false,
    });
    expect(out?.model).toBe("cursor/cli");
    expect(resolveCliSpec.mock.calls[0]?.[0]).toBe("cursor");
  });
});
