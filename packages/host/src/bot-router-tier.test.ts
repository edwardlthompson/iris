import { describe, expect, it } from "vitest";
import { tierCandidates, type RankedBotModel } from "./bot-router.js";
import type { Tier } from "./tier-shift.js";

function model(id: string, score: number, band: Tier | null): RankedBotModel {
  return {
    modelId: `pool:${id}`,
    name: id,
    archetype: "chat",
    score,
    costOutPerM: null,
    signals: [],
    band,
  };
}

const RANKED = [
  model("max-a", 90, "expensive"),
  model("perf-a", 85, "balanced"),
  model("bal-a", 80, "balanced"),
  model("bal-b", 70, "balanced"),
  model("sav-a", 60, "savings"),
];

describe("reply tier", () => {
  it("keeps only the models in the chosen band, best first", () => {
    const out = tierCandidates(RANKED, "balanced");
    expect(out.band).toBe("balanced");
    expect(out.shifted).toBe(false);
    expect(out.list.map((m) => m.modelId)).toEqual(["pool:perf-a", "pool:bal-a", "pool:bal-b"]);
  });

  it("uses the next band down when the chosen band has no model, and says it shifted", () => {
    const withoutExpensive = RANKED.filter((m) => m.band !== "expensive");
    const out = tierCandidates(withoutExpensive, "expensive");
    expect(out.band).toBe("balanced");
    expect(out.shifted).toBe(true);
    expect(out.list[0]?.modelId).toBe("pool:perf-a");
  });

  it("goes up a band only when no band below has a model", () => {
    const onlyMax = [model("max-a", 90, "expensive")];
    const out = tierCandidates(onlyMax, "savings");
    expect(out.band).toBe("expensive");
    expect(out.shifted).toBe(true);
  });

  it("returns every model when the list has no band data at all", () => {
    const bare = [model("x", 50, null), model("y", 40, null)];
    const out = tierCandidates(bare, "expensive");
    expect(out.band).toBeNull();
    expect(out.shifted).toBe(false);
    expect(out.list).toHaveLength(2);
  });

  it("returns an empty list when nothing ranked", () => {
    expect(tierCandidates([], "balanced")).toEqual({ list: [], band: null, shifted: false });
  });

  it("never lands on a Chat-disabled band, even when shifting up", () => {
    const onlyHigh = [model("max-a", 90, "expensive"), model("perf-a", 85, "balanced")];
    const out = tierCandidates(onlyHigh, "balanced", ["expensive", "balanced"]);
    expect(out).toEqual({ list: [], band: null, shifted: false });
  });

  it("stays in Balanced when Expensive is off", () => {
    const out = tierCandidates(RANKED, "balanced", ["expensive"]);
    expect(out.band).toBe("balanced");
    expect(out.list.map((m) => m.modelId)).toEqual(["pool:perf-a", "pool:bal-a", "pool:bal-b"]);
  });
});
