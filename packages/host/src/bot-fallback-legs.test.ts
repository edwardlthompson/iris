import { beforeEach, describe, expect, it, vi } from "vitest";
import { askCliLegs, askOllamaDirect } from "./bot-fallback-legs.js";
import { clearProviderHolds } from "./bot-provider-holds.js";
import { runCliLegTurn } from "./cli-leg-run.js";
import { resolveCliSpec } from "./cli-leg-registry.js";

// The legs are real command-line tools on this computer. These tests stand in for them.
vi.mock("./cli-leg-run.js", () => ({ CLI_IDLE_TIMEOUT_MS: 300_000, runCliLegTurn: vi.fn() }));
vi.mock("./cli-leg-shared.js", () => ({ cliLegReadiness: vi.fn() }));
vi.mock("./cli-leg-registry.js", () => ({ resolveCliSpec: vi.fn() }));

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** A fake Ollama: it lists the given models and answers chat with `reply`. */
function fakeOllama(models: string[], reply: string | null, chatStatus = 200): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0]) => {
    const url = String(input);
    if (url.endsWith("/api/tags")) return jsonRes({ models: models.map((name) => ({ name })) });
    if (url.endsWith("/v1/chat/completions")) {
      if (chatStatus !== 200) return new Response("nope", { status: chatStatus });
      return jsonRes({ choices: [{ message: { content: reply ?? "" } }] });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

describe("askOllamaDirect", () => {
  it("answers from the first installed model, and names it", async () => {
    const res = await askOllamaDirect({
      prompt: "Hello",
      fetchImpl: fakeOllama(["qwen2.5-coder:14b", "llama3:8b"], "Hi there."),
    });
    expect(res).toEqual({ ok: true, text: "Hi there.", model: "ollama/qwen2.5-coder:14b" });
  });

  it("says so when Ollama has no model installed", async () => {
    const res = await askOllamaDirect({ prompt: "Hello", fetchImpl: fakeOllama([], "x") });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("no model installed");
  });

  it("reports a refused chat call without throwing", async () => {
    const res = await askOllamaDirect({
      prompt: "Hello",
      fetchImpl: fakeOllama(["m"], null, 500),
    });
    expect(res).toEqual({ ok: false, error: "Ollama HTTP 500" });
  });

  it("reports an empty reply as a failure, so the turn can say so", async () => {
    const res = await askOllamaDirect({ prompt: "Hello", fetchImpl: fakeOllama(["m"], "   ") });
    expect(res).toEqual({ ok: false, error: "Ollama returned an empty reply" });
  });

  it("reports an unreachable Ollama as no model", async () => {
    const down = (async () => {
      throw new Error("connect ECONNREFUSED");
    }) as unknown as typeof fetch;
    const res = await askOllamaDirect({ prompt: "Hello", fetchImpl: down });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("not running");
  });
});

/** A leg turn that answers with the given text, as the leg's own reply. */
function legAnswers(text: string) {
  // The code under test reads only the text and the stop reason of the result.
  return {
    pid: undefined,
    cancel: () => undefined,
    result: Promise.resolve({ stopReason: "end_turn", text }),
  } as unknown as ReturnType<typeof runCliLegTurn>;
}

describe("askCliLegs", () => {
  beforeEach(() => {
    clearProviderHolds();
    vi.mocked(runCliLegTurn).mockReset();
    vi.mocked(resolveCliSpec).mockReset();
    vi.mocked(resolveCliSpec).mockImplementation(async (leg) => ({ id: leg }) as never);
  });

  it("answers from the first ready leg, and names it", async () => {
    vi.mocked(runCliLegTurn).mockReturnValueOnce(legAnswers("From codex."));
    const res = await askCliLegs({ prompt: "Hi", cwd: "C:/bots/x" });
    expect(res).toEqual({ ok: true, text: "From codex.", model: "cli/codex" });
  });

  it("refuses anything that needs approval, so a fallback can only reply", async () => {
    vi.mocked(runCliLegTurn).mockReturnValueOnce(legAnswers("ok"));
    await askCliLegs({ prompt: "Hi", cwd: "C:/bots/x" });
    const input = vi.mocked(runCliLegTurn).mock.calls[0]?.[0];
    expect(input?.level).toBe("ask");
    expect(await input?.askPhone("edit a file", {} as never)).toBe(false);
  });

  it("holds a leg whose quota is spent until its reset, and tries the next one", async () => {
    vi.mocked(runCliLegTurn)
      .mockReturnValueOnce(legAnswers("⚠ Usage quota reached. Resets in 2h."))
      .mockReturnValueOnce(legAnswers("From cursor."));
    const res = await askCliLegs({ prompt: "Hi", cwd: "C:/bots/x" });
    expect(res).toEqual({ ok: true, text: "From cursor.", model: "cli/cursor" });
    // Codex is held now, so the next prompt goes straight to cursor.
    vi.mocked(runCliLegTurn).mockReturnValueOnce(legAnswers("Again."));
    const again = await askCliLegs({ prompt: "Again", cwd: "C:/bots/x" });
    expect(again).toEqual({ ok: true, text: "Again.", model: "cli/cursor" });
    const asked = vi
      .mocked(runCliLegTurn)
      .mock.calls.map((c) => (c[0]?.spec as { id?: string }).id);
    expect(asked).toEqual(["codex", "cursor", "cursor"]);
  });

  it("says which legs are not ready when none can answer", async () => {
    vi.mocked(resolveCliSpec).mockResolvedValue(null);
    const res = await askCliLegs({ prompt: "Hi", cwd: "C:/bots/x" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("codex is not ready");
  });
});
