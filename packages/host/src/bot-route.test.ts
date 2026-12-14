import { readFileSync } from "node:fs";
import type { Stage1Result } from "@iris/router";
import { describe, expect, it } from "vitest";
import { botRouteTier, namedBotTier } from "./bot-route.js";

const sure = (preset: "savings" | "balanced" | "expensive"): Stage1Result => ({
  kind: "preset",
  preset,
  score: 0,
  signals: [],
});
const unsure: Stage1Result = { kind: "unsure", score: 0, signals: [], reason: "no signal" };

describe("botRouteTier (a bot turn's Stage 1)", () => {
  it("Auto follows Stage 1 when Stage 1 is sure", () => {
    expect(botRouteTier({ named: null, stage1: sure("expensive"), disabled: [] }).tier).toBe(
      "expensive",
    );
    expect(botRouteTier({ named: null, stage1: sure("balanced"), disabled: [] }).tier).toBe(
      "balanced",
    );
  });

  it("Auto starts on Savings when Stage 1 is unsure", () => {
    expect(botRouteTier({ named: null, stage1: unsure, disabled: [] }).tier).toBe("savings");
  });

  it("a named tier is a ceiling, so Stage 1 cannot raise it", () => {
    expect(botRouteTier({ named: "balanced", stage1: sure("expensive"), disabled: [] }).tier).toBe(
      "balanced",
    );
  });

  it("a named tier still lets Stage 1 lower the start", () => {
    expect(botRouteTier({ named: "balanced", stage1: sure("savings"), disabled: [] }).tier).toBe(
      "savings",
    );
  });

  it("a named Expensive always stays Expensive", () => {
    expect(botRouteTier({ named: "expensive", stage1: sure("savings"), disabled: [] }).tier).toBe(
      "expensive",
    );
  });

  it("unsure with a named tier keeps that tier", () => {
    expect(botRouteTier({ named: "balanced", stage1: unsure, disabled: [] }).tier).toBe("balanced");
  });

  it("the LLM triage refines the start, and a named tier still caps it", () => {
    expect(
      botRouteTier({ named: null, triageTier: "expensive", stage1: sure("savings"), disabled: [] })
        .tier,
    ).toBe("expensive");
    expect(
      botRouteTier({
        named: "balanced",
        triageTier: "expensive",
        stage1: sure("savings"),
        disabled: [],
      }).tier,
    ).toBe("balanced");
  });

  it("never uses a tier the owner switched off", () => {
    const tier = botRouteTier({
      named: null,
      stage1: sure("expensive"),
      disabled: ["expensive"],
    }).tier;
    expect(tier).not.toBe("expensive");
  });

  it("says Stage 1 decided the tier, so the log shows the rule that ran", () => {
    expect(botRouteTier({ named: null, stage1: sure("balanced"), disabled: [] }).reason).toContain(
      "Stage 1",
    );
  });
});

describe("namedBotTier", () => {
  it("is the chat's named tier first, then the bot's own, and null for Auto", () => {
    expect(namedBotTier("savings", { replyTier: "expensive" })).toBe("savings");
    expect(namedBotTier("auto", { replyTier: "expensive" })).toBe("expensive");
    expect(namedBotTier("auto", {})).toBeNull();
    expect(namedBotTier(undefined, undefined)).toBeNull();
  });
});

describe("bot turns run Stage 1", () => {
  it("bot-run classifies every turn and sets the tier through botRouteTier", () => {
    const src = readFileSync(new URL("./bot-run.ts", import.meta.url), "utf8");
    expect(src).toContain("classifyStage1(");
    expect(src).toContain("botRouteTier(");
  });
});
