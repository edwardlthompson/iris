import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCategoryCards, buildSnapshot } from "../www/ladder-build.js";
import { fitsMachine, is4Bit } from "../www/local-builds-model.js";

const build = (repo: string, quant: string, bytes: number) => ({
  repo,
  quant,
  bytes,
  source: "trusted quantizer",
});

const open = (name: string, hf: string, score: number) => ({
  models: [
    {
      id: `open/${name}`,
      name,
      provider: "open",
      huggingFaceId: hf,
      status: "active",
      pricing: { outputPerM: 1 },
    },
  ],
  scores: [
    {
      modelId: `open/${name}`,
      source: "aa-api",
      metric: "aa_gpqa",
      value: score,
      unit: "ratio",
      setting: "High",
    },
  ],
});

const exportOf = (...parts: ReturnType<typeof open>[]) => ({
  generatedAt: "2026-12-25T00:00:00Z",
  models: parts.flatMap((p) => p.models),
  scores: parts.flatMap((p) => p.scores),
});

describe("a local model counts only with a 4-bit build that fits 512 GB", () => {
  const f = exportOf(
    open("Fits", "org/fits", 0.5),
    open("Too Big", "org/big", 0.6),
    open("No Build", "org/none", 0.7),
  );
  const builds = {
    "org/fits": build("x/fits-GGUF", "Q4_K_M", 400e9),
    "org/big": build("x/big-GGUF", "Q4_K_M", 600e9),
  };

  it("keeps the model with a fitting build, and leaves out a too-big build and a model with no build", () => {
    expect(buildCategoryCards(f, "aa_local", { localBuilds: builds }).map((c) => c.name)).toEqual([
      "Fits",
    ]);
  });

  it("counts a model with no build as not local", () => {
    expect(buildCategoryCards(f, "aa_local", { localBuilds: {} })).toEqual([]);
  });

  it("lists every open-weight AA model when the builds are not checked, which is the finder's candidate list", () => {
    const names = buildCategoryCards(f, "aa_local", { checkBuilds: false }).map((c) => c.name);
    expect(names.sort()).toEqual(["Fits", "No Build", "Too Big"]);
  });

  it("carries the chosen build in the snapshot row", () => {
    const snap = buildSnapshot(f, { savedAt: 1, baseCards: [], localBuilds: builds });
    expect(snap.aaLocal.map((r: { name: string }) => r.name)).toEqual(["Fits"]);
    expect(snap.aaLocal[0].build).toEqual(builds["org/fits"]);
  });
});

describe("the bundled snapshot's local list follows the build rule", () => {
  const snap = JSON.parse(
    readFileSync(new URL("../www/ladder-snapshot.json", import.meta.url), "utf8"),
  );

  it("every listed local model has a 4-bit GGUF build that fits 512 GB", () => {
    expect(snap.aaLocal.length).toBeGreaterThan(0);
    for (const r of snap.aaLocal) {
      expect(r.build, r.name).toBeDefined();
      expect(is4Bit(r.build.quant), r.name).toBe(true);
      expect(fitsMachine(r.build.bytes), r.name).toBe(true);
    }
  });
});
