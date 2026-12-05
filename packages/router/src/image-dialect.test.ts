import { describe, expect, it } from "vitest";
import type { ImageSize } from "@iris/protocol";
import { parseImagePrompt, snapSize, translatePrompt } from "./image-dialect.js";

const sizes: ImageSize[] = [
  { width: 512, height: 512 },
  { width: 1024, height: 1024 },
  { width: 1536, height: 1024 },
  { width: 1024, height: 1536 },
];

describe("parseImagePrompt", () => {
  it("pulls out weights, things to avoid, aspect and seed", () => {
    const p = parseImagePrompt(
      "a red fox, (snowy forest:1.3), oil painting --no blurry, text --ar 3:2 --seed 42",
    );
    expect(p.terms).toEqual([
      { text: "a red fox", weight: 1 },
      { text: "snowy forest", weight: 1.3 },
      { text: "oil painting", weight: 1 },
    ]);
    expect(p.avoid).toEqual(["blurry", "text"]);
    expect(p.aspect).toEqual({ w: 3, h: 2 });
    expect(p.seed).toBe(42);
  });

  it("reads 'without X' as a thing to avoid and an explicit size", () => {
    const p = parseImagePrompt("a castle on a hill without people 1024x1536");
    expect(p.avoid).toEqual(["people"]);
    expect(p.size).toEqual({ width: 1024, height: 1536 });
    expect(p.terms[0]?.text).toBe("a castle on a hill");
  });
});

describe("snapSize", () => {
  it("picks the allowed size closest in shape, then in area", () => {
    expect(snapSize({ width: 1600, height: 1000 }, sizes)).toEqual({ width: 1536, height: 1024 });
    expect(snapSize({ width: 600, height: 600 }, sizes)).toEqual({ width: 512, height: 512 });
    expect(snapSize({ width: 900, height: 1500 }, sizes)).toEqual({ width: 1024, height: 1536 });
  });
});

describe("translatePrompt", () => {
  const raw = "a red fox, (snowy forest:1.3) --no blurry --ar 3:2 --seed 7";

  it("writes a tag-style engine's prompt with weight syntax and a separate negative prompt", () => {
    const out = translatePrompt(raw, { dialect: "tags", supportsNegative: true, sizes });
    expect(out.prompt).toBe("a red fox, (snowy forest:1.3)");
    expect(out.negativePrompt).toBe("blurry");
    expect(out.size).toEqual({ width: 1536, height: 1024 });
    expect(out.seed).toBe(7);
    expect(out.notes).toEqual([]);
  });

  it("writes a sentence-style engine's prompt, drops weights and folds the negative into the text", () => {
    const out = translatePrompt(raw, { dialect: "sentence", supportsNegative: false, sizes });
    expect(out.prompt).toBe("a red fox, snowy forest. Avoid: blurry.");
    expect(out.negativePrompt).toBeUndefined();
    expect(out.notes).toEqual(
      expect.arrayContaining([
        "This engine ignores weights, so they were dropped.",
        "This engine has no negative prompt, so it was added to the text.",
      ]),
    );
  });

  it("adds nothing the user did not write", () => {
    const out = translatePrompt("a cat", { dialect: "tags", supportsNegative: true, sizes });
    expect(out.prompt).toBe("a cat");
    expect(out.negativePrompt).toBeUndefined();
  });

  it("uses the requested size when the prompt names none", () => {
    const out = translatePrompt("a cat", {
      dialect: "tags",
      supportsNegative: true,
      sizes,
      requested: { width: 1000, height: 1000 },
    });
    expect(out.size).toEqual({ width: 1024, height: 1024 });
  });
});
