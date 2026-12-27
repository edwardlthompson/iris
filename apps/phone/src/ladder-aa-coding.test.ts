import { describe, expect, it } from "vitest";
import { buildSnapshot } from "../www/ladder-build.js";

// A small export with one closed model, one open model with a published parameter count, and one retired open model.
const ds = {
  generatedAt: "2026-12-25T00:00:00Z",
  models: [
    {
      id: "x/closed",
      name: "Closed Thing",
      provider: "x",
      status: "active",
      pricing: { outputPerM: 3 },
    },
    {
      id: "qwen/q27",
      name: "Qwen: Qwen3.5-27B",
      provider: "qwen",
      huggingFaceId: "Qwen/Qwen3.5-27B",
      status: "active",
      pricing: { outputPerM: 0.5 },
    },
    {
      id: "x/old",
      name: "Old Open",
      provider: "x",
      huggingFaceId: "x/old",
      status: "retired",
      pricing: { outputPerM: 1 },
    },
  ],
  scores: [
    {
      modelId: "x/closed",
      source: "artificialanalysis",
      metric: "aa_frontiercode_2",
      value: 0.5,
      unit: "ratio",
    },
    {
      modelId: "qwen/q27",
      source: "artificialanalysis",
      metric: "aa_frontiercode_2",
      value: 0.32,
      unit: "ratio",
    },
    {
      modelId: "qwen/q27",
      source: "huggingface",
      metric: "hf_parameters",
      value: 27781427952,
      unit: "count",
    },
    {
      modelId: "x/old",
      source: "artificialanalysis",
      metric: "aa_frontiercode_2",
      value: 0.1,
      unit: "ratio",
    },
  ],
};

describe("the AA coding rows the host reads", () => {
  const snap = buildSnapshot(ds, { savedAt: 1, baseCards: [] });

  it("keeps the score and cost of every AA coding row, highest score first", () => {
    expect(snap.aaCoding.map((r) => [r.name, r.score])).toEqual([
      ["Closed Thing", 50],
      ["Qwen: Qwen3.5-27B", 32],
      ["Old Open", 10],
    ]);
  });

  it("adds the Hugging Face id and the parameter count in billions to an open-weight row", () => {
    const qwen = snap.aaCoding.find((r) => r.name === "Qwen: Qwen3.5-27B");
    expect(qwen).toEqual({
      name: "Qwen: Qwen3.5-27B",
      score: 32,
      cost: 0.5,
      huggingFaceId: "Qwen/Qwen3.5-27B",
      paramsB: 27.78,
    });
  });

  it("leaves a closed model's row as it was, with no weights fields", () => {
    const closed = snap.aaCoding.find((r) => r.name === "Closed Thing");
    expect(closed).toEqual({ name: "Closed Thing", score: 50, cost: 3 });
  });

  it("marks a retired open-weight model, and gives an unknown size as null", () => {
    const old = snap.aaCoding.find((r) => r.name === "Old Open");
    expect(old).toEqual({
      name: "Old Open",
      score: 10,
      cost: 1,
      huggingFaceId: "x/old",
      paramsB: null,
      retired: true,
    });
  });
});
