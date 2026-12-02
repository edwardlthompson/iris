import { describe, expect, it } from "vitest";
import { ladderInventory } from "./model-ladder.js";
import { buildPoolLadderModels } from "./pool-models.js";

const OPEN_ROUTER_MODEL = "openrouter/deepseek/deepseek-v4";

describe("pool picker labels", () => {
  it("labels an OpenRouter model with the ZDR setting by default", () => {
    const [m] = buildPoolLadderModels({ poolModels: [OPEN_ROUTER_MODEL], remainingPct: 100 });
    expect(m?.label).toBe("OpenRouter · deepseek/deepseek-v4 · ZDR · providers may not retain");
  });

  it("says when OpenRouter may retain prompts", () => {
    const [m] = buildPoolLadderModels({
      poolModels: [OPEN_ROUTER_MODEL],
      remainingPct: 100,
      openRouterPrivacy: { dataCollection: "allow", zdr: false },
    });
    expect(m?.label).toBe("OpenRouter · deepseek/deepseek-v4 · May retain prompts (ZDR off)");
  });

  it("leaves Venice labels unchanged", () => {
    const [m] = buildPoolLadderModels({
      poolModels: ["venice/llama-3.3-70b"],
      remainingPct: 100,
      openRouterPrivacy: { dataCollection: "allow", zdr: false },
    });
    expect(m?.label).toBe("Venice · Llama 3.3 70B");
  });

  it("reaches the picker through the ladder when the pool is on", () => {
    const inventory = ladderInventory({
      cursorLeft: 100,
      groups: {},
      claudeOn: false,
      antiOn: false,
      poolOn: true,
      poolLeft: 100,
      poolModel: OPEN_ROUTER_MODEL,
      poolModels: [OPEN_ROUTER_MODEL],
      poolPrivacy: { dataCollection: "allow", zdr: false },
    });
    const m = inventory.find((x) => x.id === `pool:${OPEN_ROUTER_MODEL}`);
    expect(m?.label).toBe("OpenRouter · deepseek/deepseek-v4 · May retain prompts (ZDR off)");
  });
});
