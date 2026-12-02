import { describe, expect, it } from "vitest";
import { familyOf } from "./prompt-shape/family.js";
import { routePrompt, type QuotaInput } from "./route-prompt.js";

const FULL_QUOTA: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};
const TRIVIAL_PROMPT = "Reply with exactly one word: pong. Do not use any tools.";

describe("routePrompt sentText", () => {
  it("sends a task shaped for the family of the model it picked", () => {
    const r = routePrompt({
      text: "Fix the typo in the readme title",
      preset: "auto",
      quota: FULL_QUOTA,
      verifyCommands: ["pnpm test"],
    });
    expect(r.sentText.startsWith("Fix the typo in the readme title")).toBe(true);
    expect(r.sentText).toContain("## Done when");
    expect(r.shape).toMatchObject({ changed: true, family: familyOf(r.pick.id, r.pick.label) });
  });

  it("sends a fixed-reply instruction exactly as typed", () => {
    const r = routePrompt({ text: TRIVIAL_PROMPT, preset: "max", quota: FULL_QUOTA });
    expect(r.sentText).toBe(TRIVIAL_PROMPT);
    expect(r.shape.changed).toBe(false);
  });

  it("shaping does not change which model the prompt goes to", () => {
    const text = "Fix the typo in the readme title";
    const plain = routePrompt({ text, preset: "auto", quota: FULL_QUOTA });
    const shaped = routePrompt({
      text,
      preset: "auto",
      quota: FULL_QUOTA,
      verifyCommands: ["pnpm test"],
    });
    expect(shaped.pick.id).toBe(plain.pick.id);
  });
});
