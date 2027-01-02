import { beforeEach, describe, expect, it, vi } from "vitest";

const runCliPrompt = vi.fn();
const resolveCliSpec = vi.fn();

vi.mock("./cli-leg-prompt.js", () => ({ runCliPrompt: (...a: unknown[]) => runCliPrompt(...a) }));
vi.mock("./cli-leg-registry.js", () => ({
  resolveCliSpec: (...a: unknown[]) => resolveCliSpec(...a),
}));
vi.mock("./cli-leg-shared.js", () => ({ cliLegReadiness: {} }));
const claudeRun = vi.hoisted(() => vi.fn());
const claudeOpts = vi.hoisted(() => vi.fn());
vi.mock("@iris/adapter-claude", () => ({
  createCliClaudeRuntime: () => ({}),
  ClaudeSession: class {
    constructor(opts: unknown) {
      claudeOpts(opts);
    }
    run = claudeRun;
  },
}));

const NOTICE =
  "Profiling all 36 local repositories in read-only mode. Once they are collected, I will search for news.\n\n⚠ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 74h30m6s.";

describe("the CLI fallback and quota notices", () => {
  beforeEach(() => {
    vi.resetModules();
    // Claude is not ready in these tests unless a test says so: the existing legs keep their order.
    claudeRun.mockReset();
    claudeOpts.mockReset();
    claudeRun.mockRejectedValue(new Error("claude not ready"));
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

  it("does not take an executor error as the answer, forgets that leg's session, and tries the next", async () => {
    const err =
      "⚠ agent executor error: expected tool step at index 388, got CORTEX_STEP_TYPE_PLANNER_RESPONSE";
    runCliPrompt.mockResolvedValueOnce({ stopReason: "end_turn", text: err, usage: {} });
    runCliPrompt.mockResolvedValueOnce({
      stopReason: "end_turn",
      text: "A real answer.",
      usage: {},
    });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const attempts: Array<{ model: string; ok: boolean }> = [];
    const out = await tryBotCliFallback({
      botId: "b2",
      prompt: "news",
      cwd: "C:/tmp",
      level: "turbo",
      askPhone: async () => false,
      onAttempt: (a) => attempts.push(a),
    });
    expect(attempts[0]).toMatchObject({ ok: false });
    expect(out?.text).toBe("A real answer.");
  });

  it("treats a billing wall as an unusable leg, holds it, and tries the next one", async () => {
    runCliPrompt.mockResolvedValueOnce({
      stopReason: "end_turn",
      text: "Add a payment method to continue.",
      usage: {},
    });
    runCliPrompt.mockResolvedValueOnce({
      stopReason: "end_turn",
      text: "Funded answer.",
      usage: {},
    });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const out = await tryBotCliFallback({
      botId: "b3",
      prompt: "news",
      cwd: "C:/tmp",
      level: "turbo",
      askPhone: async () => false,
      onAttempt: () => undefined,
    });
    expect(out?.text).toBe("Funded answer.");
  });

  it("holds Claude after an error:success subscription refusal and moves to the next leg", async () => {
    claudeRun.mockResolvedValueOnce({
      stopReason: "error:success",
      texts: [
        "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due",
      ],
      usage: {},
    });
    runCliPrompt.mockResolvedValueOnce({
      stopReason: "end_turn",
      text: "Fallback leg answered.",
      usage: {},
    });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const attempts: Array<{ model: string; ok: boolean; detail?: string }> = [];
    const out = await tryBotCliFallback({
      botId: "b-sub",
      prompt: "news",
      cwd: "C:/tmp",
      level: "turbo",
      askPhone: async () => false,
      onAttempt: (a) => attempts.push(a),
    });
    expect(out?.text).toBe("Fallback leg answered.");
    expect(attempts[0]?.detail).toMatch(/billing wall/);
    const { isProviderHeld } = await import("./bot-provider-holds.js");
    expect(isProviderHeld("cli:claude")).toBe(true);
  });

  it("answers from Claude first when Claude is ready, and does not fall to Ollama or the other legs", async () => {
    claudeRun.mockResolvedValueOnce({
      stopReason: "end_turn",
      texts: ["Claude answer."],
      usage: { inputTokens: 1, outputTokens: 2 },
    });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    const out = await tryBotCliFallback({
      botId: "b4",
      prompt: "argus",
      cwd: "C:/tmp",
      level: "turbo",
      tier: "balanced",
      askPhone: async () => false,
    });
    expect(out?.model).toBe("claude-sonnet-5-5");
    expect(out?.text).toBe("Claude answer.");
    expect(runCliPrompt).not.toHaveBeenCalled();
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

  it("uses dontAsk instead of plan mode on Claude for chat/scheduled bots at Ask", async () => {
    claudeRun.mockResolvedValueOnce({ stopReason: "end_turn", texts: ["OK"], usage: {} });
    const { tryBotCliFallback } = await import("./bot-cli-fallback.js");
    await tryBotCliFallback({
      botId: "chat-1",
      prompt: "checklist",
      cwd: "C:/tmp",
      level: "ask",
      chatBot: true,
      onlyLeg: "claude",
      askPhone: async () => false,
    });
    expect(claudeOpts).toHaveBeenCalledWith(expect.objectContaining({ permissionMode: "dontAsk" }));

    claudeOpts.mockReset();
    claudeRun.mockResolvedValueOnce({ stopReason: "end_turn", texts: ["OK"], usage: {} });
    await tryBotCliFallback({
      botId: "repo-1",
      prompt: "plan refactor",
      cwd: "C:/tmp",
      level: "ask",
      chatBot: false,
      onlyLeg: "claude",
      askPhone: async () => false,
    });
    expect(claudeOpts).toHaveBeenCalledWith(expect.objectContaining({ permissionMode: "plan" }));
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
    expect(await botCliLegOrder("balanced")).toEqual(["claude", "antigravity", "cursor", "grok"]);
  });

  it("puts a funded leg from the ladder first, and keeps spent legs last rather than dropping them", async () => {
    const { botCliLegOrder, setBotLadderSource } = await import("./bot-cli-fallback.js");
    setBotLadderSource(async () => ({ quota: funded }));
    const order = await botCliLegOrder("balanced");
    expect(order[0]).toBe("cursor");
    expect(order.slice().sort()).toEqual(["antigravity", "claude", "cursor", "grok"]);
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

  it("honors manual sourceOrder in botCliLegOrder ahead of AA ladder order", async () => {
    const { botCliLegOrder, setBotLadderSource } = await import("./bot-cli-fallback.js");
    setBotLadderSource(async () => ({
      quota: { cursorLeft: 100, groups: {}, claudeOn: true, antiOn: true, grokOn: true },
      sourceOrder: ["leg:antigravity", "leg:grok", "leg:claude", "leg:cursor"],
    }));
    const order = await botCliLegOrder("balanced");
    expect(order).toEqual(["antigravity", "grok", "claude", "cursor"]);
  });

  it("cancels the underlying ACP run on timeout instead of orphaning it", async () => {
    const { tryBotCliFallback, BOT_CLI_DEFAULT_TIMEOUT_MS } = await import("./bot-cli-fallback.js");
    expect(BOT_CLI_DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(180_000);
    const cancel = vi.fn();
    runCliPrompt.mockImplementation(
      (input: { trackRun?: (fn: () => void) => () => void }) =>
        new Promise(() => {
          input.trackRun?.(cancel);
        }),
    );
    const attempts: Array<{ ok: boolean; detail?: string }> = [];
    const out = await tryBotCliFallback({
      botId: "b-timeout",
      prompt: "long scan",
      cwd: "C:/tmp",
      level: "turbo",
      onlyLeg: "antigravity",
      timeoutMs: 25,
      askPhone: async () => false,
      onAttempt: (a) => attempts.push(a),
    });
    expect(out).toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(attempts[0]?.detail).toMatch(/timed out/);
  });
});
