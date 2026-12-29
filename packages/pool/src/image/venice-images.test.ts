import { describe, expect, it } from "vitest";
import { createVeniceImagesEngine } from "./venice-images.js";

describe("createVeniceImagesEngine", () => {
  it("sends safe_mode false for Unrestricted pictures and leaves the provider's blur on for Safe ones", async () => {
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
    // Unrestricted: Venice does not blur. Safe: the censored model keeps its own blur, so the model does the censoring.
    expect(calls[0]?.body.safe_mode).toBe(false);
    expect(calls[1]?.body.safe_mode).toBe(true);
  });

  it("a Safe picture that Venice's own filter blurs is that model's final answer, not a technical failure", async () => {
    const fetchStub = async () =>
      new Response(JSON.stringify({ images: ["QUJD"] }), {
        status: 200,
        headers: { "x-venice-is-blurred": "true" },
      });
    const eng = createVeniceImagesEngine({
      id: "venice-gpt-image-2",
      model: "gpt-image-2",
      pricePerImageUsd: 0.27,
      resolveKey: async () => "vk-test",
      fetch: fetchStub,
    });
    const err = await eng
      .run(
        {
          prompt: "test",
          width: 1024,
          height: 1024,
          count: 1,
          op: "generate",
          contentMode: "safe",
        },
        () => {},
        new AbortController().signal,
      )
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ name: "ImageRefusal", refusal: true });
    expect(String((err as Error).message)).toMatch(/its own filter blurred/);
  });

  it("treats Venice's content-violation flag as the model's refusal, with the model's own words", async () => {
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
    const err = await eng
      .run(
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
      )
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ name: "ImageRefusal", refusal: true });
    expect(String((err as Error).message)).toMatch(/content violation/i);
  });

  it("turns a content-policy rejection (HTTP 422) into a refusal that carries the model's words", async () => {
    const fetchStub = async () =>
      new Response(JSON.stringify({ error: "Content policy violation: prompt rejected" }), {
        status: 422,
      });
    const eng = createVeniceImagesEngine({
      id: "venice-gpt-image-2",
      model: "gpt-image-2",
      pricePerImageUsd: 0.27,
      resolveKey: async () => "vk-test",
      fetch: fetchStub,
    });
    const err = await eng
      .run(
        {
          prompt: "test",
          width: 1024,
          height: 1024,
          count: 1,
          op: "generate",
          contentMode: "safe",
        },
        () => {},
        new AbortController().signal,
      )
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ name: "ImageRefusal", refusal: true });
    expect(String((err as Error).message)).toMatch(/Content policy violation: prompt rejected/);
  });

  it("a server error is a technical failure, not a refusal, so the next engine can try", async () => {
    const fetchStub = async () => new Response("upstream timeout", { status: 503 });
    const eng = createVeniceImagesEngine({
      id: "venice-gpt-image-2",
      model: "gpt-image-2",
      pricePerImageUsd: 0.27,
      resolveKey: async () => "vk-test",
      fetch: fetchStub,
    });
    const err = await eng
      .run(
        {
          prompt: "test",
          width: 1024,
          height: 1024,
          count: 1,
          op: "generate",
          contentMode: "safe",
        },
        () => {},
        new AbortController().signal,
      )
      .catch((e: unknown) => e);
    expect(err).not.toMatchObject({ refusal: true });
  });

  it("sends quality only to a model that takes it, and only when the job sets it", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchStub = async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ images: ["QUJD"] }), { status: 200 });
    };
    const eng = createVeniceImagesEngine({
      id: "venice-gpt-image-2",
      model: "gpt-image-2",
      pricePerImageUsd: 0.27,
      qualityPricesUsd: { low: 0.02, medium: 0.07, high: 0.27 },
      resolveKey: async () => "vk-test",
      fetch: fetchStub,
    });
    const job = {
      prompt: "a sign",
      width: 1024,
      height: 1024,
      count: 1,
      op: "generate" as const,
      contentMode: "safe" as const,
    };
    await eng.run({ ...job, quality: "medium" }, () => {}, new AbortController().signal);
    await eng.run(job, () => {}, new AbortController().signal);
    expect(bodies[0]?.quality).toBe("medium");
    expect(bodies[1]).not.toHaveProperty("quality");
  });

  it("never sends quality to a model that does not take it", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchStub = async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ images: ["QUJD"] }), { status: 200 });
    };
    const eng = createVeniceImagesEngine({
      id: "venice-nano-banana-pro",
      model: "nano-banana-pro",
      pricePerImageUsd: 0.18,
      resolveKey: async () => "vk-test",
      fetch: fetchStub,
    });
    await eng.run(
      {
        prompt: "a sign",
        width: 1024,
        height: 1024,
        count: 1,
        op: "generate",
        contentMode: "safe",
        quality: "medium",
      },
      () => {},
      new AbortController().signal,
    );
    expect(bodies[0]).not.toHaveProperty("quality");
  });

  it("records the price of the quality that was made, and the default price when none is set", async () => {
    const fetchStub = async () =>
      new Response(JSON.stringify({ images: ["QUJD"] }), { status: 200 });
    const eng = createVeniceImagesEngine({
      id: "venice-gpt-image-2",
      model: "gpt-image-2",
      pricePerImageUsd: 0.27,
      qualityPricesUsd: { low: 0.02, medium: 0.07, high: 0.27 },
      resolveKey: async () => "vk-test",
      fetch: fetchStub,
    });
    const job = {
      prompt: "a sign",
      width: 1024,
      height: 1024,
      count: 1,
      op: "generate" as const,
      contentMode: "safe" as const,
    };
    const medium = await eng.run(
      { ...job, quality: "medium" },
      () => {},
      new AbortController().signal,
    );
    const standard = await eng.run(job, () => {}, new AbortController().signal);
    expect(medium.costUsd).toBeCloseTo(0.07, 6);
    expect(standard.costUsd).toBeCloseTo(0.27, 6);
  });
});
