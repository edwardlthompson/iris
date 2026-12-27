import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aaScoreOf } from "./aa-order.js";
import { localModelScoreKeys, resetAaTableCache } from "./aa-table.js";
import { aaPriceOf, tierForModel } from "./aa-tier.js";
import { buildLadderPlan, frontierRungs, rungCandidates } from "./ladder-plan.js";
import { ladderInventory } from "./model-ladder.js";

describe("installed local models auto-rank on the routing ladder by AA score", () => {
  let dir = "";
  let prevEnv: string | undefined;

  beforeAll(() => {
    prevEnv = process.env.IRIS_LADDER_SNAPSHOT;
    dir = mkdtempSync(path.join(tmpdir(), "iris-local-ladder-"));
    const snap = path.join(dir, "ladder-snapshot.json");
    writeFileSync(
      snap,
      JSON.stringify({
        savedAt: Date.now(),
        aaCoding: [{ name: "Step 3.5 Flash", cost: 0.3, score: 32.6 }],
        aaLocal: [
          {
            name: "Meta: Muse Glimmer 1.5",
            score: 31,
            cost: 0,
            huggingFaceId: "meta-models/Muse-Glimmer-1.5-30B",
          },
          {
            name: "Meta: Muse Glimmer 30B",
            score: 6,
            cost: 0,
            huggingFaceId: "meta-models/Muse-Glimmer-30B",
          },
        ],
      }),
      "utf8",
    );
    process.env.IRIS_LADDER_SNAPSHOT = snap;
    resetAaTableCache();
  });

  afterAll(() => {
    if (prevEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
    else process.env.IRIS_LADDER_SNAPSHOT = prevEnv;
    resetAaTableCache();
    rmSync(dir, { recursive: true, force: true });
  });

  it("normalizes local model labels/tags to match aaLocal entries", () => {
    expect(
      localModelScoreKeys({
        id: "llamacpp:muse-glimmer-1.5-30b",
        label: "Local · Muse Glimmer 1.5 30B",
      }),
    ).toContain("muse glimmer 1 5");
    expect(
      aaScoreOf(
        { id: "llamacpp:muse-glimmer-1.5-30b", label: "Local · Muse Glimmer 1.5 30B" },
        undefined,
      ),
    ).toBe(31);
    expect(
      aaScoreOf(
        {
          id: "ollama:hf.co/meta-models/Muse-Glimmer-30B-GGUF:Q4_K_M",
          label: "Local · Muse Glimmer 30B",
        },
        undefined,
      ),
    ).toBe(6);
  });

  it("places installed llama.cpp and Ollama local models in Free tier, complications, and $0 rungs ranked by AA score", () => {
    const inv = ladderInventory({
      cursorLeft: 100,
      groups: {},
      claudeOn: false,
      antiOn: false,
      grokOn: false,
      poolOn: false,
      llamacppModels: [{ id: "muse-glimmer-1.5-30b", label: "Muse Glimmer 1.5 30B" }],
      ollamaModels: ["hf.co/meta-models/Muse-Glimmer-30B-GGUF:Q4_K_M"],
    });
    const glimmer = inv.find((m) => m.id === "llamacpp:muse-glimmer-1.5-30b");
    expect(glimmer).toBeDefined();
    expect(glimmer?.level).toBe("free");
    expect(glimmer?.score).toBe(31);
    expect(glimmer?.remainingPct).toBe(100);
    expect(aaPriceOf(glimmer!)).toBe(0);
    expect(tierForModel(glimmer!)).toBe("free");

    const plan = buildLadderPlan(inv, { aa_coding_agent: { "step 3 5 flash": 32.6 } });
    const free = plan.tiers.find((t) => t.tier === "free")!;
    expect(free.models.map((m) => m.id)).toEqual([
      "llamacpp:muse-glimmer-1.5-30b",
      "ollama:hf.co/meta-models/Muse-Glimmer-30B-GGUF:Q4_K_M",
    ]);
    expect(free.models[0]?.aaScore).toBe(31);
    expect(free.models[1]?.aaScore).toBe(6);

    const coding = plan.complications.find((c) => c.category === "aa_coding_agent")!;
    expect(coding.models[0]?.id).toBe("llamacpp:muse-glimmer-1.5-30b");
    const rungs = frontierRungs(rungCandidates(inv, { "step 3 5 flash": 32.6 }), {
      collapse: false,
      includeFree: true,
    });
    expect(rungs[0]?.label).toBe("Local · Muse Glimmer 1.5 30B");
    expect(rungs[0]?.price).toBe(0);
    expect(rungs[0]?.score).toBe(31);
    expect(rungs[0]?.funded).toBe(true);
  });

  it("invalidates legsSnapshot and broadcasts a fresh status after local install/uninstall", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(here, "control.ts"), "utf8");
    const installBlock = src.slice(src.indexOf("await installLocalModel"));
    const uninstallBlock = src.slice(src.indexOf('if (msg.type === "local_model_uninstall")'));
    expect(installBlock.slice(0, 900)).toContain("legsSnapshot.invalidate()");
    expect(uninstallBlock.slice(0, 1200)).toContain("legsSnapshot.invalidate()");
  });
});
