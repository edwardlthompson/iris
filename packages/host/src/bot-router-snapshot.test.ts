import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { benchmarkSnapshotPath, selectBestBotModel } from "./bot-router.js";

const FIXED_MODEL = "pool:venice/openai-gpt-4o-mini-2024-07-18";

let dir = "";
let savedSnapshot: string | undefined;
let savedHome: string | undefined;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-snapshot-"));
  savedSnapshot = process.env.IRIS_LADDER_SNAPSHOT;
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = dir;
});

afterEach(() => {
  if (savedSnapshot === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshot;
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(dir, { recursive: true, force: true });
});

describe("routing needs the benchmark snapshot", () => {
  it("says so, and uses a fixed model, when the snapshot is missing", async () => {
    process.env.IRIS_LADDER_SNAPSHOT = join(dir, "missing.json");
    expect(benchmarkSnapshotPath()).toBeNull();
    const picked = await selectBestBotModel({ prompt: "Hi", availableModels: ["venice/x"] });
    expect(picked.modelId).toBe(FIXED_MODEL);
    expect(picked.reason).toContain("No benchmark data");
  });

  it("ranks from the snapshot when IRIS_LADDER_SNAPSHOT names one", async () => {
    const file = join(dir, "snapshot.json");
    writeFileSync(
      file,
      JSON.stringify({
        byCategory: {
          knowledge: [{ name: "venice/x", score: 80, cost: 1, band: "balanced" }],
        },
      }),
    );
    process.env.IRIS_LADDER_SNAPSHOT = file;
    expect(benchmarkSnapshotPath()).toBe(file);
    const picked = await selectBestBotModel({ prompt: "Hi", availableModels: ["venice/x"] });
    expect(picked.modelId).toBe("pool:venice/x");
    expect(picked.reason).not.toContain("No benchmark data");
  });
});
