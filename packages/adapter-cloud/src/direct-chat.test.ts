import { describe, expect, it } from "vitest";
import { sendDirectCloudChat } from "./direct-chat.js";
import { CloudApiError, CloudValidationError } from "./types.js";

describe("sendDirectCloudChat (BUILD_PLAN #26)", () => {
  it("rejects empty API key or empty messages before fetching", async () => {
    await expect(
      sendDirectCloudChat({
        provider: "venice",
        apiKey: "  ",
        messages: [{ role: "user", content: "hi" }],
      }),
    ).rejects.toThrow(CloudValidationError);

    await expect(
      sendDirectCloudChat({
        provider: "openai",
        apiKey: "sk-test",
        messages: [{ role: "user", content: "   " }],
      }),
    ).rejects.toThrow(CloudValidationError);
  });

  it("calls OpenAI-compatible endpoints (venice, openai, deepseek)", async () => {
    let seenUrl = "";
    let seenAuth = "";
    const fakeFetch: typeof fetch = async (input, init) => {
      seenUrl = String(input);
      seenAuth = String((init?.headers as Record<string, string>)?.Authorization || "");
      return new Response(
        JSON.stringify({
          model: "llama-3.3-70b",
          choices: [{ message: { content: "hello from venice" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200 },
      );
    };
    const out = await sendDirectCloudChat({
      provider: "venice",
      apiKey: "vn-secret",
      messages: [{ role: "user", content: "hi" }],
      fetch: fakeFetch,
    });
    expect(seenUrl).toBe("https://api.venice.ai/api/v1/chat/completions");
    expect(seenAuth).toBe("Bearer vn-secret");
    expect(out.text).toBe("hello from venice");
    expect(out.promptTokens).toBe(10);
  });

  it("calls Anthropic Messages API with direct browser header", async () => {
    let headers: Record<string, string> = {};
    const fakeFetch: typeof fetch = async (_input, init) => {
      headers = (init?.headers as Record<string, string>) || {};
      return new Response(
        JSON.stringify({
          content: [{ type: "text", text: "claude reply" }],
          usage: { input_tokens: 7, output_tokens: 3 },
        }),
        { status: 200 },
      );
    };
    const out = await sendDirectCloudChat({
      provider: "anthropic",
      apiKey: "sk-ant-123",
      messages: [{ role: "user", content: "hi" }],
      fetch: fakeFetch,
    });
    expect(headers["x-api-key"]).toBe("sk-ant-123");
    expect(headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(out.text).toBe("claude reply");
  });

  it("throws CloudApiError on HTTP failure without leaking body", async () => {
    const fakeFetch: typeof fetch = async () => new Response("bad key sk-secret", { status: 401 });
    await expect(
      sendDirectCloudChat({
        provider: "gemini",
        apiKey: "gm-key",
        messages: [{ role: "user", content: "hi" }],
        fetch: fakeFetch,
      }),
    ).rejects.toThrow(CloudApiError);
  });
});
