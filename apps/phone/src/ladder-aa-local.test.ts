import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as build from "../www/ladder-build.js";
import {
  buildAllCategories,
  buildCategoryCards,
  buildSnapshot,
  LOCAL_HF_OVERRIDES,
} from "../www/ladder-build.js";

const view = readFileSync(new URL("../www/ladder-view.js", import.meta.url), "utf8");

// Open-weight models with Hugging Face ids, one closed model, one open model the export does not link (it takes the
// reviewed override), and one retired open model. A model with several settings for one benchmark counts that
// benchmark once, at its best setting. Every open model publishes a parameter count, since the list needs one.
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
    {
      id: "ling/fin",
      name: "inclusionAI: Ling 3.0 Flash Fin",
      provider: "inclusionAI",
      status: "active",
      pricing: { outputPerM: 0.2 },
    },
  ],
  scores: [
    {
      modelId: "x/closed",
      source: "aa-api",
      metric: "aa_gpqa",
      value: 0.9,
      unit: "ratio",
      setting: "High",
    },
    {
      modelId: "qwen/q27",
      source: "aa-api",
      metric: "aa_gpqa",
      value: 0.8,
      unit: "ratio",
      setting: "High",
    },
    {
      modelId: "qwen/q27",
      source: "aa-api",
      metric: "aa_gpqa",
      value: 0.3,
      unit: "ratio",
      setting: "Non-reasoning",
    },
    {
      modelId: "qwen/q27",
      source: "aa-api",
      metric: "aa_tau2",
      value: 0.4,
      unit: "ratio",
      setting: "High",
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
      source: "aa-api",
      metric: "aa_gpqa",
      value: 0.1,
      unit: "ratio",
      setting: "High",
    },
    { modelId: "x/old", source: "huggingface", metric: "hf_parameters", value: 8e9, unit: "count" },
    {
      modelId: "ling/fin",
      source: "aa-api",
      metric: "aa_gpqa",
      value: 0.5,
      unit: "ratio",
      setting: "High",
    },
  ],
};

/** A one-model export: an open model AA scored at `score` (a 0–1 ratio), with `params` billions published (null: none). */
function oneOpenModel(name: string, score: number, params: number | null, status = "active") {
  const id = `open/${name.replace(/\W+/g, "-").toLowerCase()}`;
  return {
    models: [{ id, name, provider: "open", huggingFaceId: id, status, pricing: { outputPerM: 1 } }],
    scores: [
      {
        modelId: id,
        source: "aa-api",
        metric: "aa_gpqa",
        value: score,
        unit: "ratio",
        setting: "High",
      },
      ...(params === null
        ? []
        : [
            {
              modelId: id,
              source: "huggingface",
              metric: "hf_parameters",
              value: params * 1e9,
              unit: "count",
            },
          ]),
    ],
  };
}

/** A 4-bit GGUF build of the given size, as the builds table records it. */
function gguf(bytes: number) {
  return { repo: "x/open-GGUF", quant: "Q4_K_M", bytes, source: "trusted quantizer" };
}

function exportOf(...parts: ReturnType<typeof oneOpenModel>[]) {
  return {
    generatedAt: ds.generatedAt,
    models: parts.flatMap((p) => p.models),
    scores: parts.flatMap((p) => p.scores),
  };
}

describe("the AA-tested local list", () => {
  it("lists every open-weight model AA scored, best first, and no closed model", () => {
    expect(
      buildCategoryCards(ds, "aa_local", { checkBuilds: false }).map((c) => [c.name, c.score]),
    ).toEqual([
      ["Qwen: Qwen3.5-27B", 60],
      ["inclusionAI: Ling 3.0 Flash Fin", 50],
      ["Old Open", 10],
    ]);
  });

  it("counts each benchmark once, at the model's best setting", () => {
    const qwen = buildCategoryCards(ds, "aa_local", { checkBuilds: false }).find(
      (c) => c.name === "Qwen: Qwen3.5-27B",
    );
    expect(qwen?.steps).toBe("2 benches");
    expect(qwen?.score).toBe(60);
  });

  it("marks a retired model in its steps line rather than dropping it", () => {
    const old = buildCategoryCards(ds, "aa_local", { checkBuilds: false }).find(
      (c) => c.name === "Old Open",
    );
    expect(old?.steps).toBe("1 bench · retired");
  });

  it("takes the reviewed Hugging Face link for a model the export does not link", () => {
    expect(LOCAL_HF_OVERRIDES["inclusionAI: Ling 3.0 Flash Fin"]).toBe(
      "inclusionAI/Ling-3.0-flash-FIN",
    );
    expect(
      buildCategoryCards(ds, "aa_local", { checkBuilds: false }).some(
        (c) => c.name === "inclusionAI: Ling 3.0 Flash Fin",
      ),
    ).toBe(true);
  });

  it("is not capped at the chart's card limit, unlike the other AA categories", () => {
    const many = {
      generatedAt: ds.generatedAt,
      models: Array.from({ length: 80 }, (_, i) => ({
        id: `m/${i}`,
        name: `Open ${i}`,
        provider: "m",
        huggingFaceId: `m/${i}`,
        status: "active",
        pricing: { outputPerM: 1 },
      })),
      scores: [
        ...Array.from({ length: 80 }, (_, i) => ({
          modelId: `m/${i}`,
          source: "aa-api",
          metric: "aa_gpqa",
          value: (i + 1) / 100,
          unit: "ratio",
          setting: "High",
        })),
        ...Array.from({ length: 80 }, (_, i) => ({
          modelId: `m/${i}`,
          source: "huggingface",
          metric: "hf_parameters",
          value: 8e9,
          unit: "count",
        })),
      ],
    };
    expect(buildCategoryCards(many, "aa_local", { checkBuilds: false })).toHaveLength(80);
    expect(buildCategoryCards(many, "aa_gpqa")).toHaveLength(75);
  });

  it("breaks a tie in score by name, so the order does not depend on the export", () => {
    const tied = {
      generatedAt: ds.generatedAt,
      models: [
        {
          id: "b/zed",
          name: "Zed Open",
          provider: "b",
          huggingFaceId: "b/zed",
          status: "active",
          pricing: { outputPerM: 1 },
        },
        {
          id: "a/alpha",
          name: "Alpha Open",
          provider: "a",
          huggingFaceId: "a/alpha",
          status: "active",
          pricing: { outputPerM: 1 },
        },
      ],
      scores: [
        {
          modelId: "b/zed",
          source: "aa-api",
          metric: "aa_gpqa",
          value: 0.5,
          unit: "ratio",
          setting: "High",
        },
        {
          modelId: "a/alpha",
          source: "aa-api",
          metric: "aa_gpqa",
          value: 0.5,
          unit: "ratio",
          setting: "High",
        },
        {
          modelId: "b/zed",
          source: "huggingface",
          metric: "hf_parameters",
          value: 8e9,
          unit: "count",
        },
        {
          modelId: "a/alpha",
          source: "huggingface",
          metric: "hf_parameters",
          value: 8e9,
          unit: "count",
        },
      ],
    };
    expect(buildCategoryCards(tied, "aa_local", { checkBuilds: false }).map((c) => c.name)).toEqual(
      ["Alpha Open", "Zed Open"],
    );
  });

  it("is one of the categories the snapshot builds", () => {
    expect(Object.keys(buildAllCategories(ds, { baseCards: [] }))).toContain("aa_local");
  });

  it("keeps the same list in the snapshot for the host, with the weights fields", () => {
    const snap = buildSnapshot(ds, { savedAt: 1, baseCards: [], checkBuilds: false });
    // No fixture row carries aa_intelligence_index, so none has an AA score: each keeps its benchmark average, marked.
    expect(snap.aaLocal).toEqual([
      {
        name: "Qwen: Qwen3.5-27B",
        score: null,
        indexed: false,
        benchAvg: 60,
        cost: 0,
        huggingFaceId: "Qwen/Qwen3.5-27B",
        paramsB: 27.78,
      },
      {
        name: "inclusionAI: Ling 3.0 Flash Fin",
        score: null,
        indexed: false,
        benchAvg: 50,
        cost: 0,
        huggingFaceId: "inclusionAI/Ling-3.0-flash-FIN",
        paramsB: 127.49,
      },
      {
        name: "Old Open",
        score: null,
        indexed: false,
        benchAvg: 10,
        cost: 0,
        huggingFaceId: "x/old",
        paramsB: 8,
        retired: true,
      },
    ]);
    expect(snap.byCategory.aa_local).toHaveLength(3);
  });
});

describe("the local list is free and runnable on some local device", () => {
  it("ranks every local model as free: cost 0 and the Free band", () => {
    const cards = buildCategoryCards(ds, "aa_local", { checkBuilds: false });
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) {
      expect(c.cost).toBe(0);
      expect(c.band).toBe("Free");
    }
  });

  it("leaves out a model whose 4-bit build is too big for a 512 GB machine, and keeps one that just fits", () => {
    // 509 GB of weights + 2 GB of context = 511 GB (fits); 511 GB + 2 GB = 513 GB (does not); 900 GB (does not).
    const f = exportOf(
      oneOpenModel("Just Fits", 0.5, 835),
      oneOpenModel("Just Over", 0.9, 840),
      oneOpenModel("Huge", 0.8, 1000),
    );
    const localBuilds = {
      "open/just-fits": gguf(509e9),
      "open/just-over": gguf(511e9),
      "open/huge": gguf(900e9),
    };
    expect(buildCategoryCards(f, "aa_local", { localBuilds }).map((c) => c.name)).toEqual([
      "Just Fits",
    ]);
  });

  it("lists a model by its build rather than its parameter count, and leaves out one with no build", () => {
    const f = exportOf(oneOpenModel("Sized Open", 0.5, 8), oneOpenModel("Unsized Open", 0.9, null));
    const localBuilds = { "open/unsized-open": gguf(8e9) };
    expect(buildCategoryCards(f, "aa_local", { localBuilds }).map((c) => c.name)).toEqual([
      "Unsized Open",
    ]);
  });

  it("leaves out a model whose Hugging Face repository is not public", () => {
    const f = exportOf(oneOpenModel("StepFun: Step 5", 0.4, 100));
    expect(buildCategoryCards(f, "aa_local")).toEqual([]);
  });

  it("draws the free list as one centred column under one Free band, with no price axis", () => {
    const chart = build.chartFor(buildCategoryCards(ds, "aa_local", { checkBuilds: false }));
    expect(chart.scales.bands.map((b: { name: string }) => b.name)).toEqual(["Free"]);
    expect(chart.points.every((p: { left: number }) => p.left === 50)).toBe(true);
    expect(chart.scales.xTicks).toEqual([]);
    expect(chart.scales.minorX).toEqual([]);
    expect(chart.curves).toEqual([]);
  });

  it("keeps the owner's own Ollama models off this list", () => {
    expect(build.AA_ONLY_CATEGORIES.has("aa_local")).toBe(true);
    expect(view).toContain("AA_ONLY_CATEGORIES.has(catKey)");
  });
});

describe("the ladder's category menu", () => {
  it("offers the AA-tested local list as its own category", () => {
    expect(view).toContain('["aa_local", "Local models (AA-tested)"]');
  });

  it("names the ComfyUI list for what it is, image generators", () => {
    expect(view).toContain('["image_local", "Local image generators (ComfyUI)"]');
    expect(view).not.toContain("Image Generator (Local / ComfyUI)");
  });
});
