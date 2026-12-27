import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  LLAMACPP_CAPABILITIES,
  LLAMACPP_LEG_ID,
  LLAMACPP_LEG_LABEL,
  estimateLlamacppTurnCostUsd,
  llamacppLadderModel,
  llamacppLegEntry,
} from "./llamacpp-leg.js";
import { legPriority } from "./model-ladder.js";

const here = dirname(fileURLToPath(import.meta.url));
const ladderPlanModel = readFileSync(
  join(here, "../../../apps/phone/www/ladder-plan-model.js"),
  "utf8",
);

describe("llamacpp leg registration (S92-01 / brief S91-01)", () => {
  it("registers the leg with the required single-model capability profile", () => {
    const entry = llamacppLegEntry(true);
    expect(entry.id).toBe(LLAMACPP_LEG_ID);
    expect(entry.label).toBe(LLAMACPP_LEG_LABEL);
    expect(entry.singleModel).toBe(true);
    expect(entry.ready).toBe(true);
    expect(LLAMACPP_CAPABILITIES).toEqual({
      headless: true,
      streaming: true,
      toolApproval: true,
      imageInput: false,
      planMode: false,
      modelSelect: false,
      resume: false,
      costReporting: true,
      costPerTurnUsd: 0,
      baseUrlOverride: false,
    });
    expect(ladderPlanModel).toContain('llamacpp: "llama.cpp (local)"');
  });

  it("ranks llamacpp after paid CLI legs and the Venice pool", () => {
    const localPrio = legPriority({ id: "llamacpp:muse-glimmer-1.5-30b", leg: "llamacpp" });
    expect(localPrio).toBeLessThan(legPriority({ id: "claude:haiku-5.5", leg: "claude" }));
    expect(localPrio).toBeLessThan(legPriority({ id: "grok-4.7:medium", leg: "cursor" }));
    expect(localPrio).toBeLessThan(legPriority({ id: "pool:venice/qwen", leg: "pool" }));
  });

  it("reports $0 per turn and produces a free-tier single model entry", () => {
    expect(estimateLlamacppTurnCostUsd(50_000, 12_000)).toBe(0);
    const model = llamacppLadderModel("muse-glimmer-1.5-30b", "Muse Glimmer 1.5 30B");
    expect(model.leg).toBe("llamacpp");
    expect(model.level).toBe("free");
    expect(model.id).toBe("llamacpp:muse-glimmer-1.5-30b");
  });

  it("records live S92-10 migration measurements and smoke prompt in the feature doc", () => {
    const doc = readFileSync(join(here, "../../../docs/features/llamacpp-leg.md"), "utf8");
    expect(doc).toContain("70c3bdbb72b581b457ec7b53199b9a6411f857f9212faa4c6ae908d302cf3b32");
    expect(doc).toContain("42.55 tok/s");
    expect(doc).toContain("TTFT `407 ms`");
    expect(doc).toContain("isPalindrome");
  });
});
