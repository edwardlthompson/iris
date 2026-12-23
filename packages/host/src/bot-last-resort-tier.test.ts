import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearProviderHolds } from "./bot-provider-holds.js";
import {
  VENICE_LAST_RESORT,
  modelCandidates,
  modelInEnabledTier,
  replyReason,
} from "./bot-run-candidates.js";
import type { IrisBot } from "./bots-schedules.js";
import type { Tier } from "./tier-shift.js";

const T0 = 1_000_000;
/** The owner's switches as they are stored: only Savings is on. */
const OFF: Tier[] = ["free", "balanced", "expensive"];
const GLM = "pool:venice/z-ai-glm-5-3-flash";

// A fixed benchmark snapshot, so each model's band is known: GPT-5.4 Mini is Balanced, GLM 5.3 Flash is Savings.
let dir = "";
let previousSnapshot: string | undefined;

beforeEach(() => {
  clearProviderHolds();
  dir = mkdtempSync(join(tmpdir(), "iris-last-resort-"));
  const path = join(dir, "ladder-snapshot.json");
  writeFileSync(
    path,
    JSON.stringify({
      byCategory: {
        aa_intel: [
          { name: "OpenAI: GPT-5.4 Mini", score: 40, cost: 4.5, band: "Balanced", provenance: [] },
          { name: "GLM 5.3 Flash", score: 30, cost: 0.5, band: "Savings", provenance: [] },
        ],
      },
    }),
  );
  previousSnapshot = process.env.IRIS_LADDER_SNAPSHOT;
  process.env.IRIS_LADDER_SNAPSHOT = path;
});

afterEach(() => {
  clearProviderHolds();
  if (previousSnapshot === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = previousSnapshot;
  rmSync(dir, { recursive: true, force: true });
});

function bot(over: Partial<IrisBot> = {}): IrisBot {
  return { id: "bot_test", name: "Test", mode: "chat", systemPrompt: "", ...over } as IrisBot;
}

const picked = { modelId: GLM, archetype: "chat" as const };

describe("modelInEnabledTier", () => {
  it("allows every model when no tier is switched off", () => {
    expect(modelInEnabledTier("pool:venice/openai-gpt-54-mini", [])).toBe(true);
  });

  it("refuses a model whose benchmark band is switched off", () => {
    expect(modelInEnabledTier("pool:venice/openai-gpt-54-mini", OFF)).toBe(false);
  });

  it("allows a model whose benchmark band is on", () => {
    expect(modelInEnabledTier(GLM, OFF)).toBe(true);
  });

  it("refuses a model the benchmark does not place, while any tier is off", () => {
    expect(modelInEnabledTier("pool:venice/some-unlisted-model", ["balanced"])).toBe(false);
  });
});

describe("the last resort under the owner's tier switches", () => {
  it("is not tried when its tier is switched off", () => {
    const list = modelCandidates(
      bot(),
      picked,
      [GLM, VENICE_LAST_RESORT],
      "savings",
      false,
      OFF,
      T0,
    );
    expect(list).not.toContain(VENICE_LAST_RESORT);
  });

  it("is still tried when no tier is switched off", () => {
    const list = modelCandidates(
      bot(),
      picked,
      [GLM, VENICE_LAST_RESORT],
      "savings",
      false,
      [],
      T0,
    );
    expect(list).toContain(VENICE_LAST_RESORT);
  });
});

describe("replyReason", () => {
  it("keeps the router's reason when the picked model is the one that answered", () => {
    expect(
      replyReason({
        picked: GLM,
        pickedReason: "Top chat benchmark (GLM 5.3 Flash)",
        answered: "venice/z-ai-glm-5-3-flash",
      }),
    ).toBe("Top chat benchmark (GLM 5.3 Flash)");
  });

  it("names the model that answered when the router's pick did not", () => {
    const why = replyReason({
      picked: "pool:venice/gpt-5.6-luna",
      pickedReason: "Top research benchmark (GPT-5.6 Luna, score 35.9)",
      answered: "venice/z-ai-glm-5-3-flash",
    });
    expect(why.startsWith("Answered by venice/z-ai-glm-5-3-flash")).toBe(true);
    expect(why).toContain("the router had picked venice/gpt-5.6-luna");
    expect(why).toContain("Top research benchmark");
  });
});
