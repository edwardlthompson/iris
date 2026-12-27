import { describe, expect, it } from "vitest";
import type { LadderModel } from "./model-ladder.js";
import { botSteps, botStepLabel, claudeAliasOf } from "./bot-steps.js";

function rung(
  index: number,
  model: Partial<LadderModel> & { id: string; leg: LadderModel["leg"]; label: string },
) {
  return {
    index,
    label: model.label,
    leg: model.leg,
    score: 50 + index,
    price: 1,
    funded: true,
    model: model as LadderModel,
  };
}

const rungs = [
  rung(0, { id: "pool:venice/cheap", leg: "pool", label: "Cheap" }),
  rung(1, { id: "claude-sonnet-5-5", leg: "claude", label: "Claude Sonnet 5.5" }),
  rung(2, { id: "pool:venice/big", leg: "pool", label: "Big" }),
];
const VENICE = "pool:venice/openai-gpt-54-mini";

describe("bot turn steps", () => {
  it("walks the funded rungs in failover order, with the CLI rung on its own leg", () => {
    const steps = botSteps({
      rungs,
      rungIndex: 1,
      localCands: ["pool:ollama/qwen"],
      otherCands: ["pool:never/used"],
      venice: VENICE,
    });
    expect(steps.map(botStepLabel)).toEqual([
      "claude-sonnet-5-5",
      "venice/big",
      "venice/cheap",
      "ollama/qwen",
      "venice/openai-gpt-54-mini",
    ]);
    expect(steps[0]!.kind).toBe("cli");
  });

  it("puts local models after every funded rung and Venice last", () => {
    const steps = botSteps({
      rungs,
      rungIndex: 0,
      localCands: ["pool:ollama/qwen"],
      otherCands: [],
      venice: VENICE,
    });
    const labels = steps.map(botStepLabel);
    expect(labels.indexOf("ollama/qwen")).toBeGreaterThan(labels.indexOf("claude-sonnet-5-5"));
    expect(labels.indexOf("ollama/qwen")).toBeGreaterThan(labels.indexOf("big"));
    expect(labels[labels.length - 1]).toBe("venice/openai-gpt-54-mini");
  });

  it("keeps the given order when there are no rungs (no AA ladder or a pinned bot)", () => {
    const steps = botSteps({
      localCands: ["pool:local/a"],
      otherCands: ["pool:first", "pool:second"],
      venice: VENICE,
    });
    expect(steps.map(botStepLabel)).toEqual(["first", "second", "local/a"]);
    expect(steps.every((st) => st.kind === "pool")).toBe(true);
  });

  it("runs a scheduled cloud path as its one step", () => {
    const steps = botSteps({
      cloudPath: "pool:cloud/one",
      rungs,
      rungIndex: 0,
      localCands: [],
      otherCands: [],
      venice: VENICE,
    });
    expect(steps.map(botStepLabel)).toEqual(["cloud/one"]);
  });

  it("names the Claude alias from the rung", () => {
    expect(claudeAliasOf({ id: "claude-opus-5-5", label: "Opus" } as LadderModel)).toBe("opus");
    expect(claudeAliasOf({ id: "claude-haiku-5-5", label: "Haiku" } as LadderModel)).toBe("haiku");
    expect(claudeAliasOf({ id: "claude-sonnet-5-5", label: "Sonnet" } as LadderModel)).toBe(
      "sonnet",
    );
  });

  it("orders steps by manual sourceOrder ahead of rung failover and Venice last resort", () => {
    const antiRung = rung(3, {
      id: "ag:sonnet",
      leg: "antigravity",
      label: "Antigravity · Claude Sonnet 5.5",
    });
    const steps = botSteps({
      rungs: [...rungs, antiRung],
      rungIndex: 0,
      localCands: ["ollama/qwen"],
      otherCands: [],
      venice: VENICE,
      sourceOrder: ["leg:antigravity", "leg:claude", "pool", "leg:ollama"],
    });
    expect(steps.map(botStepLabel)).toEqual([
      "antigravity/cli",
      "claude-sonnet-5-5",
      "venice/cheap",
      "venice/big",
      "venice/openai-gpt-54-mini",
      "ollama/qwen",
    ]);
  });

  it("includes funded off-frontier extraCliModels when sourceOrder is active", () => {
    const offFrontierAnti = {
      id: "ag:gemini",
      leg: "antigravity",
      label: "Antigravity · Gemini",
      level: "balanced",
      quota: "ag",
      remainingPct: 100,
    } as LadderModel;
    const steps = botSteps({
      rungs,
      rungIndex: 0,
      localCands: ["llamacpp:muse-glimmer-1.5-30b"],
      otherCands: [],
      extraCliModels: [offFrontierAnti],
      venice: VENICE,
      sourceOrder: ["leg:antigravity", "leg:llamacpp", "leg:claude", "pool"],
    });
    expect(steps.map(botStepLabel)).toEqual([
      "antigravity/cli",
      "llamacpp:muse-glimmer-1.5-30b",
      "claude-sonnet-5-5",
      "venice/cheap",
      "venice/big",
      "venice/openai-gpt-54-mini",
    ]);
  });
});
