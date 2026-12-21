import { describe, expect, it } from "vitest";
import { matchComposerSuggestions } from "../www/slash-autocomplete.js";

describe("composer autocomplete (A-072)", () => {
  it("matches slash commands and skills at start of input", () => {
    const res = matchComposerSuggestions("/co");
    expect(res.trigger).toBe("/");
    expect(res.items.some((it) => it.cmd === "/compact")).toBe(true);
    expect(res.items.some((it) => it.cmd === "/code-reviewer")).toBe(true);
  });

  it("matches @ context tokens mid-sentence", () => {
    const res = matchComposerSuggestions("Please inspect @dif");
    expect(res.trigger).toBe("@");
    expect(res.tokenStart).toBe(15);
    expect(res.items.map((it) => it.cmd)).toContain("@diff");
  });

  it("returns no suggestions for plain prose", () => {
    expect(matchComposerSuggestions("Fix the failing unit test").items).toEqual([]);
  });
});
