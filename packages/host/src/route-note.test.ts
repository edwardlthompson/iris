import { describe, expect, it } from "vitest";
import { routeNote } from "./route-note.js";
import { routePrompt, type QuotaInput } from "./route-prompt.js";

const FULL_QUOTA: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};
const TRIVIAL_PROMPT = "Reply with exactly one word: pong. Do not use any tools.";

const rated = (preset: "savings" | "balanced" | "balanced" | "expensive") => ({
  kind: "preset" as const,
  preset,
  score: 1,
  signals: [],
});

describe("routeNote", () => {
  it("says what Stage 1 rated an Auto prompt", () => {
    expect(
      routeNote({
        mode: "auto",
        named: null,
        preset: "savings",
        stage1: rated("savings"),
        pickLabel: "Haiku 5.5",
      }),
    ).toBe("Auto: Stage 1 rated it Savings.");
  });

  it("says when the named preset capped a harder rating", () => {
    expect(
      routeNote({
        mode: "auto",
        named: "balanced",
        preset: "balanced",
        stage1: rated("expensive"),
        pickLabel: "Sonnet 5.5",
      }),
    ).toBe("Balanced preset: Stage 1 rated it Expensive, capped at Balanced.");
  });

  it("does not claim a cap when the rating is within the ceiling", () => {
    expect(
      routeNote({
        mode: "auto",
        named: "balanced",
        preset: "savings",
        stage1: rated("savings"),
        pickLabel: "Haiku 5.5",
      }),
    ).toBe("Balanced preset: Stage 1 rated it Savings.");
  });

  it("says why an unsure Stage 1 used the preset it did", () => {
    expect(
      routeNote({
        mode: "auto",
        named: null,
        preset: "balanced",
        stage1: { kind: "unsure", score: 0, signals: [], reason: "few signals" },
        pickLabel: "Sonnet 5.5",
      }),
    ).toBe("Auto: Stage 1 was unsure (few signals), so it uses Balanced.");
  });

  it("explains the Expensive preset, which does not depend on Stage 1", () => {
    expect(
      routeNote({
        mode: "auto",
        named: "expensive",
        preset: "expensive",
        stage1: rated("savings"),
        pickLabel: "Fable 5.2",
      }),
    ).toBe("Expensive preset: top model first, then the next one down.");
  });

  it("names a manual pick", () => {
    expect(
      routeNote({
        mode: "manual",
        named: null,
        preset: null,
        stage1: null,
        pickLabel: "Grok 4.7 xhigh",
      }),
    ).toBe("Manual pick: Grok 4.7 xhigh.");
  });
});

describe("a credit hold in the note", () => {
  it("says which model is on hold, and for how long", () => {
    expect(
      routeNote({
        mode: "auto",
        named: null,
        preset: "expensive",
        stage1: rated("expensive"),
        pickLabel: "Antigravity · Claude Opus 5.5 High",
        skipped: { label: "Claude Fable 5.2", minutes: 12 },
      }),
    ).toBe(
      "Auto: Stage 1 rated it Expensive. Claude Fable 5.2 has no usage credits (retry in 12 min).",
    );
  });

  it("explains a held model picked by hand", () => {
    expect(
      routeNote({
        mode: "manual",
        named: null,
        preset: null,
        stage1: null,
        pickLabel: "Claude Fable 5.2",
        skipped: { label: "Claude Fable 5.2", minutes: 12 },
      }),
    ).toBe("Claude Fable 5.2 has no usage credits (retry in 12 min), so another model runs.");
  });

  it("says so when an Expensive route moves past a held Fable", () => {
    const r = routePrompt({
      text: TRIVIAL_PROMPT,
      preset: "expensive",
      quota: { ...FULL_QUOTA, creditsOut: { "claude:fable-5.2": 12 } },
    });
    // Gemini 4 Neon costs less than Opus 5.5 High and scores at least as well on AA, so Opus is left out of the Expensive band.
    expect(r.pick.id).toBe("ag:gemini-4-neon");
    expect(r.note).toBe(
      "Expensive preset: top model first, then the next one down. Claude Fable 5.2 has no usage credits (retry in 12 min).",
    );
  });
});

describe("routePrompt's note", () => {
  it("is the reason for an Expensive route", () => {
    const r = routePrompt({ text: TRIVIAL_PROMPT, preset: "expensive", quota: FULL_QUOTA });
    expect(r.note).toBe("Expensive preset: top model first, then the next one down.");
  });

  it("is the Stage 1 reading for an Auto prompt", () => {
    const r = routePrompt({
      text: "fix the typo in the readme title",
      preset: "auto",
      quota: FULL_QUOTA,
    });
    expect(r.note).toMatch(/^Auto: Stage 1 (rated it|was unsure)/);
  });

  it("names a manual pick", () => {
    const r = routePrompt({
      text: "audit code",
      preset: "manual",
      model: "grok-4.7:low",
      quota: FULL_QUOTA,
    });
    expect(r.note).toMatch(/^Manual pick: /);
  });
});
