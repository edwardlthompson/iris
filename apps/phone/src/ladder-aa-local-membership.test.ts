import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as build from "../www/ladder-build.js";

// An open-weight model AA has indexed is AA-tested even when AA published no ratio benchmark row for it, so it must
// reach the local list (and the finder) instead of being dropped before its build is checked. Checked 2026-12-25.
const model = (id: string, name: string, huggingFaceId: string | null) => ({
  id,
  name,
  slug: id,
  provider: "lab",
  contextLength: 131072,
  pricing: { inputPerM: 0, outputPerM: 0, basis: "maker", providerCount: 1 },
  releasedAt: "2026-12-20",
  huggingFaceId,
});

const ds = {
  generatedAt: "2026-12-25T00:00:00.000Z",
  models: [
    model("lab/index-only", "Lab: Index Only", "lab/Index-Only-30B"),
    model("lab/ratio-only", "Lab: Ratio Only", "lab/Ratio-Only-30B"),
    model("lab/closed", "Lab: Closed", null),
  ],
  scores: [
    {
      modelId: "lab/index-only",
      source: "aa-api",
      metric: "aa_intelligence_index",
      value: 41,
      unit: "index",
      observedAt: "2026-12-25",
    },
    {
      modelId: "lab/ratio-only",
      source: "aa-api",
      metric: "aa_gpqa",
      value: 0.8,
      unit: "ratio",
      observedAt: "2026-12-25",
    },
    {
      modelId: "lab/closed",
      source: "aa-api",
      metric: "aa_intelligence_index",
      value: 50,
      unit: "index",
      observedAt: "2026-12-25",
    },
  ],
};

type Card = { modelId?: string; score: number | null; indexed?: boolean; benchAvg?: number | null };

describe("an AA-indexed open model joins the AA-tested local list", () => {
  const cards = build.buildCategoryCards(ds, "aa_local", {
    keepModelId: true,
    checkBuilds: false,
    limit: Infinity,
  }) as Card[];

  it("lists a model that has only its Intelligence Index, ranked by that index", () => {
    const card = cards.find((c) => c.modelId === "lab/index-only");
    expect(card).toBeDefined();
    expect(card?.indexed).toBe(true);
    expect(card?.score).toBe(41);
  });

  it("gives that model no benchmark average, since it has no benchmark rows", () => {
    const card = cards.find((c) => c.modelId === "lab/index-only");
    expect(card?.benchAvg).toBeNull();
  });

  it("keeps a ratio-only model as before: unindexed, scored by its benchmark average", () => {
    const card = cards.find((c) => c.modelId === "lab/ratio-only");
    expect(card?.indexed).toBe(false);
    expect(card?.score).toBe(80);
  });

  it("still leaves out an indexed model with no public Hugging Face repository", () => {
    expect(cards.some((c) => c.modelId === "lab/closed")).toBe(false);
  });
});

describe("the shipped local list keeps the AA-indexed open models it had skipped", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const snap = JSON.parse(readFileSync(resolve(here, "../www/ladder-snapshot.json"), "utf8")) as {
    aaLocal: Array<{ name: string; score: number | null; indexed: boolean; huggingFaceId: string }>;
  };

  it("lists DeepSeek V4.1 Flash 1214 at AA index 40, the highest local index, which the earlier rule left out", () => {
    const row = snap.aaLocal.find(
      (r) => r.huggingFaceId === "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    );
    expect(row?.indexed).toBe(true);
    expect(row?.score).toBe(40);
    expect(snap.aaLocal.filter((r) => r.indexed).every((r) => (r.score ?? 0) <= 40)).toBe(true);
  });
});
