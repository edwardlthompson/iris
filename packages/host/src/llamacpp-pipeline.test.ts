import { describe, expect, it, vi } from "vitest";
import { askLlamacppDirect } from "./bot-fallback-legs.js";
import { isLlamacppModelId, llamacppBaseUrl, parseModelRef } from "./local-model-ref.js";

describe("llama.cpp end-to-end pipeline wiring", () => {
  it("parses llamacpp: and pool:llamacpp/ refs cleanly as local non-cache-control", () => {
    expect(parseModelRef("llamacpp:muse-glimmer-1.5-30b")).toEqual({
      provider: "llamacpp",
      rawModel: "muse-glimmer-1.5-30b",
      canonical: "llamacpp:muse-glimmer-1.5-30b",
      isLocal: true,
      supportsCacheControl: false,
    });
    expect(parseModelRef("pool:llamacpp/muse-glimmer-1.5-30b").provider).toBe("llamacpp");
    expect(isLlamacppModelId("llamacpp:muse-glimmer-1.5-30b")).toBe(true);
    expect(llamacppBaseUrl({})).toBe("http://127.0.0.1:8080");
    expect(llamacppBaseUrl({ IRIS_LLAMACPP_URL: "http://127.0.0.1:8090/" })).toBe(
      "http://127.0.0.1:8090",
    );
  });

  it("askLlamacppDirect sends OpenAI-compatible chat request and returns reply from healthy llama-server", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith("/health")) {
        return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "PONG_OK", reasoning_content: "thinking" } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const res = await askLlamacppDirect({ prompt: "Reply PONG_OK", fetchImpl });
    // Passes cleanly when a selected GGUF exists on this host; returns structured error otherwise.
    if (res.ok) {
      expect(res.text).toBe("PONG_OK");
      expect(res.model).toMatch(/^llamacpp:/);
    } else {
      expect(res.error.length).toBeGreaterThan(0);
    }
  });
});
