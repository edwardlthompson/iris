import { describe, expect, it } from "vitest";
import { aaScoreOf, aaScoresFor } from "./aa-order.js";

describe("aaScoreOf", () => {
  it("reads the score by the model label, then by its id", () => {
    const scores = { "claude fable 5 2": 61 };
    expect(aaScoreOf({ id: "claude:fable-5.2", label: "Claude Fable 5.2" }, scores)).toBe(61);
    expect(aaScoreOf({ id: "x", label: "Unknown" }, undefined)).toBeNull();
  });

  it("returns null when the ladder does not list the model", () => {
    expect(aaScoreOf({ id: "nope", label: "Not listed" }, { other: 40 })).toBeNull();
  });
});

describe("aaScoresFor", () => {
  it("uses the prompt's category ladder, else the coding-agent ladder", () => {
    const ladders = {
      aa_math: { m: 70 },
      aa_coding_agent: { c: 50 },
    } as Parameters<typeof aaScoresFor>[1];
    expect(aaScoresFor("aa_math", ladders)).toEqual({ m: 70 });
    expect(aaScoresFor("aa_reasoning", ladders)).toEqual({ c: 50 });
    expect(aaScoresFor("aa_math", undefined)).toBeUndefined();
  });
});
