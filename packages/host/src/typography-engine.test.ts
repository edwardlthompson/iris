import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeImageEngine } from "@iris/pool";
import { IMAGE_LADDER_MODELS } from "./image-ladder.js";
import { createImageService } from "./image-service.js";
import { TYPOGRAPHY_ENGINE, detectTypographyRoute } from "./image-studio-pro.js";
import { testMedia } from "./media-test-phone.js";

const mediaTest = testMedia();

const PROBE = async () => ({
  gpu: null,
  ramMb: null,
  cpuCores: null,
  arch: null,
  unifiedMemory: false,
  freeDiskMb: null,
  probedAt: 0,
});

/** Sends one picture request through a fresh service and returns the id of the engine that made it. */
async function engineThatMade(
  engines: FakeImageEngine[],
  extra: { engine?: string; preferEngine?: string; cloudMode?: string } = {},
): Promise<string | undefined> {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-typo-"));
  const svc = createImageService({
    ...mediaTest.options,
    dir,
    discover: async () => engines,
    probe: PROBE,
  });
  const sent: Array<Record<string, unknown>> = [];
  await svc.handle(
    { type: "image_generate", threadId: "t", prompt: 'a poster saying "OPEN"', ...extra },
    (r) => void sent.push(r),
  );
  const done = sent.find((r) => r.type === "image_done") as
    { receipts?: Array<{ engineId: string }> } | undefined;
  return done?.receipts?.[0]?.engineId;
}

describe("typography engine", () => {
  it("is an engine the image ladder registers, so it exists whenever Venice is set up", () => {
    expect(IMAGE_LADDER_MODELS.map((entry) => entry.id)).toContain(TYPOGRAPHY_ENGINE);
  });

  it("routes quoted text, logos, posters and titles to it", () => {
    expect(detectTypographyRoute('a sign saying "OPEN"').recommendedModel).toBe(TYPOGRAPHY_ENGINE);
    expect(detectTypographyRoute("a logo for a bakery").recommendedModel).toBe(TYPOGRAPHY_ENGINE);
    expect(detectTypographyRoute("a poster of the city").recommendedModel).toBe(TYPOGRAPHY_ENGINE);
  });

  it("leaves ordinary prompts without a route", () => {
    expect(detectTypographyRoute("a mountain lake at dawn")).toEqual({
      hasText: false,
      recommendedModel: null,
    });
  });

  it("makes the picture on the engine it names, even when the usual pick would choose another", async () => {
    const top = new FakeImageEngine({
      id: TYPOGRAPHY_ENGINE,
      kind: "cloud",
      info: { models: ["gpt-image-2"] },
    });
    const other = new FakeImageEngine({
      id: "venice-nano-banana-pro",
      kind: "cloud",
      info: { models: ["nano-banana-pro"] },
    });
    // Without a preference the usual pick takes the top ladder score, GPT Image 2 (96 over 93).
    expect(await engineThatMade([top, other])).toBe(TYPOGRAPHY_ENGINE);
    expect(top.runs).toBe(1);
    expect(await engineThatMade([top, other], { preferEngine: "venice-nano-banana-pro" })).toBe(
      "venice-nano-banana-pro",
    );
    expect(other.runs).toBe(1);
    expect(top.runs).toBe(1);
    // The agent tool's default call passes engine "auto", which must not block the preference.
    expect(
      await engineThatMade([top, other], {
        engine: "auto",
        preferEngine: "venice-nano-banana-pro",
      }),
    ).toBe("venice-nano-banana-pro");
    expect(other.runs).toBe(2);
  });

  it("falls back to the usual pick when the typography engine is not set up", async () => {
    const local = new FakeImageEngine({ id: "fake-local", info: { models: ["fake.safetensors"] } });
    expect(await engineThatMade([local], { preferEngine: TYPOGRAPHY_ENGINE })).toBe("fake-local");
  });

  it("in Cloud mode, picks the typography engine rather than the first cloud engine", async () => {
    const first = new FakeImageEngine({
      id: "venice-flux-2-max",
      kind: "cloud",
      info: { models: ["flux-2-max"] },
    });
    const text = new FakeImageEngine({
      id: TYPOGRAPHY_ENGINE,
      kind: "cloud",
      info: { models: ["gpt-image-2"] },
    });
    expect(
      await engineThatMade([first, text], {
        cloudMode: "cloud",
        preferEngine: TYPOGRAPHY_ENGINE,
      }),
    ).toBe(TYPOGRAPHY_ENGINE);
  });
});
