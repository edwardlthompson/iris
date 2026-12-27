import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import { estimateTurnCostUsd } from "./cost-estimate.js";

/**
 * #161: a pool model is priced from its own AA row, the same row the ladder shows for it. A shorter AA name that the
 * model's name contains must not price it, and the longest matching name wins when there is no exact row.
 */

const ONE_MILLION_INPUT = { inputTokens: 1_000_000, outputTokens: 0 };

describe("estimateTurnCostUsd prices a pool model from its own AA row (#161)", () => {
  let dir = "";
  let previous: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-cost-lookup-"));
    const file = join(dir, "ladder-snapshot.json");
    // "Gemma 4" is listed first, so a first-match lookup would price the 31B model at its price.
    writeFileSync(
      file,
      JSON.stringify({
        savedAt: Date.now(),
        aaCoding: [
          { name: "Gemma 4", score: 10, cost: 0.1 },
          { name: "Google: Gemma 4 31B", score: 33.3, cost: 0.355 },
        ],
      }),
    );
    previous = process.env.IRIS_LADDER_SNAPSHOT;
    process.env.IRIS_LADDER_SNAPSHOT = file;
    resetAaTableCache();
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
    else process.env.IRIS_LADDER_SNAPSHOT = previous;
    resetAaTableCache();
    rmSync(dir, { recursive: true, force: true });
  });

  it("finds the Venice id's own row, with its vendor prefix written with a hyphen", () => {
    // Output 0.355 a million; input is priced at a quarter of that, so one million input tokens cost 0.08875.
    const usd = estimateTurnCostUsd({
      model: "pool:venice/google-gemma-4-31b",
      ...ONE_MILLION_INPUT,
    });
    expect(usd).toBeCloseTo(0.08875, 6);
  });

  it("with no exact row, prices the model from the longest AA name it contains", () => {
    // "gemma 4 31b it" contains "gemma 4 31b" (the 0.355 row) and "gemma 4" (the 0.1 row); the longer name is the model.
    const usd = estimateTurnCostUsd({ model: "pool:venice/gemma-4-31b-it", ...ONE_MILLION_INPUT });
    expect(usd).toBeCloseTo(0.08875, 6);
  });
});
