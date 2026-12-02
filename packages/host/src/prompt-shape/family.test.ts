import { describe, expect, it } from "vitest";
import { familyOf } from "./family.js";

describe("familyOf", () => {
  it("maps each ladder id to its model family", () => {
    expect(familyOf("claude:sonnet-5.5")).toBe("claude");
    expect(familyOf("ag:claude-opus-5.5")).toBe("claude");
    expect(familyOf("grok-4.7:low")).toBe("grok");
    expect(familyOf("grok-build:low")).toBe("grok");
    expect(familyOf("ag:gemini-4-neon")).toBe("gemini");
    expect(familyOf("ag:gpt-oss-120b")).toBe("gpt");
  });

  it("reads the label too, so a model named only by its product still maps", () => {
    expect(familyOf("ag:flash", "Antigravity · Gemini Flash")).toBe("gemini");
  });

  it("falls back to generic for any other model", () => {
    expect(familyOf("cursor:mystery-1")).toBe("generic");
    expect(familyOf("ag:unknown", "Antigravity · Mystery")).toBe("generic");
    expect(familyOf("")).toBe("generic");
  });
});
