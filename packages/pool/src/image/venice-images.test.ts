import { describe, expect, it } from "vitest";
import { createVeniceImagesEngine } from "./venice-images.js";

describe("createVeniceImagesEngine", () => {
  it("passes safe_mode: false only when unrestricted engine runs in unrestricted mode", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchStub = async (url: string, init?: RequestInit) => {
      if (init?.body) calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ images: ["QUJD"] }), { status: 200 });
    };
    const eng = createVeniceImagesEngine({
      id: "venice-lustify-v8",
      model: "lustify-v8",
      pricePerImageUsd: 0.01,
      resolveKey: async () => "vk-test",
      unrestricted: true,
      fetch: fetchStub,
    });

    await eng.run(
      {
        prompt: "test",
        width: 1024,
        height: 1024,
        count: 1,
        op: "generate",
        contentMode: "unrestricted",
      },
      () => {},
      new AbortController().signal,
    );
    await eng.run(
      { prompt: "test", width: 1024, height: 1024, count: 1, op: "generate", contentMode: "safe" },
      () => {},
      new AbortController().signal,
    );

    expect(calls[0]?.url).toBe("https://api.venice.ai/api/v1/image/generate");
    expect(calls[0]?.body.safe_mode).toBe(false);
    expect(calls[1]?.body.safe_mode).toBe(true);
  });

  it("throws when Venice returns a content-violation or blurred header so pool can fail over", async () => {
    const fetchStub = async () =>
      new Response(JSON.stringify({ images: ["QUJD"] }), {
        status: 200,
        headers: { "x-venice-is-content-violation": "true" },
      });
    const eng = createVeniceImagesEngine({
      id: "venice-lustify-v8",
      model: "lustify-v8",
      pricePerImageUsd: 0.01,
      resolveKey: async () => "vk-test",
      unrestricted: true,
      fetch: fetchStub,
    });
    await expect(
      eng.run(
        {
          prompt: "test",
          width: 1024,
          height: 1024,
          count: 1,
          op: "generate",
          contentMode: "unrestricted",
        },
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toThrow(/censored/i);
  });
});
