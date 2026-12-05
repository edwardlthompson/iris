import { describe, expect, it } from "vitest";
import { askVeniceDirect, VENICE_BOT_FALLBACK_MODEL } from "./venice-direct.js";

type Call = { url: string; init: RequestInit };

/** A fetch stand-in that records each call and answers with the given status and JSON body. */
function fakeFetch(status: number, body: unknown, calls: Call[]): typeof fetch {
  return async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { "content-type": "application/json" } });
  };
}

describe("askVeniceDirect", () => {
  it("asks Venice directly with the key and returns the reply, not a pool route", async () => {
    const calls: Call[] = [];
    const out = await askVeniceDirect({
      prompt: "Say hi",
      model: "venice/openai-gpt-4o-mini-2024-07-18",
      apiKey: "k-test-123",
      fetchImpl: fakeFetch(200, { choices: [{ message: { content: "  Hello there.  " } }] }, calls),
    });
    expect(out).toEqual({
      ok: true,
      text: "Hello there.",
      model: "venice/openai-gpt-4o-mini-2024-07-18",
    });
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe("https://api.venice.ai/api/v1/chat/completions");
    expect(new Headers(call?.init.headers).get("authorization")).toBe("Bearer k-test-123");
    expect(JSON.parse(String(call?.init.body))).toEqual({
      model: "openai-gpt-4o-mini-2024-07-18",
      messages: [{ role: "user", content: "Say hi" }],
    });
  });

  it("uses the bot fallback model when none is given", async () => {
    const calls: Call[] = [];
    await askVeniceDirect({
      prompt: "hi",
      apiKey: "k-test-123",
      fetchImpl: fakeFetch(200, { choices: [{ message: { content: "ok" } }] }, calls),
    });
    expect(VENICE_BOT_FALLBACK_MODEL).toBe("openai-gpt-4o-mini-2024-07-18");
    expect(JSON.parse(String(calls[0]?.init.body)).model).toBe(VENICE_BOT_FALLBACK_MODEL);
  });

  it("reports a refusal with its status, and never includes the key", async () => {
    const calls: Call[] = [];
    const out = await askVeniceDirect({
      prompt: "hi",
      apiKey: "k-test-123",
      fetchImpl: fakeFetch(402, { error: "Insufficient balance for k-test-123" }, calls),
    });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.error).toContain("Venice HTTP 402");
    expect(out.error).not.toContain("k-test-123");
  });

  it("reports an empty reply as an error", async () => {
    const out = await askVeniceDirect({
      prompt: "hi",
      apiKey: "k-test-123",
      fetchImpl: fakeFetch(200, { choices: [{ message: { content: "   " } }] }, []),
    });
    expect(out).toEqual({ ok: false, error: "Venice returned an empty reply" });
  });

  it("reports a network failure as an error instead of throwing", async () => {
    const failing: typeof fetch = async () => {
      throw new Error("socket hang up");
    };
    const out = await askVeniceDirect({ prompt: "hi", apiKey: "k-test-123", fetchImpl: failing });
    expect(out).toEqual({ ok: false, error: "socket hang up" });
  });

  it("does not call Venice when there is no key", async () => {
    const calls: Call[] = [];
    const out = await askVeniceDirect({
      prompt: "hi",
      apiKey: "   ",
      fetchImpl: fakeFetch(200, {}, calls),
    });
    expect(out).toEqual({ ok: false, error: "no Venice key is set" });
    expect(calls).toHaveLength(0);
  });
});
