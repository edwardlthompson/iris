import { describe, expect, it } from "vitest";
import { agDialLabel } from "../www/ag-dial.js";

describe("Antigravity usage dials", () => {
  it("names the Claude and GPT group Claude/GPT, whatever its id", () => {
    expect(agDialLabel({ id: "agy-claude", name: "Antigravity · Claude/GPT" })).toBe("Claude/GPT");
    expect(agDialLabel({ id: "ag-claudegpt" })).toBe("Claude/GPT");
    expect(agDialLabel({ id: "ag-gpt" })).toBe("Claude/GPT");
  });

  it("names the Gemini group Gemini", () => {
    expect(agDialLabel({ id: "agy-gemini" })).toBe("Gemini");
    expect(agDialLabel({ id: "ag-gemini" })).toBe("Gemini");
  });

  it("gives no dial to a figure that is neither family", () => {
    expect(agDialLabel({ id: "agy-cli" })).toBeNull();
    expect(agDialLabel(null)).toBeNull();
  });
});
