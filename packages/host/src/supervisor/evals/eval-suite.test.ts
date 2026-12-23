import { describe, expect, it } from "vitest";
import { runRoutingCalibrationBenchmark, runSupervisorTrapSuite } from "./trap-scenarios.js";

describe("Adversarial agent & router eval harness (#108)", () => {
  it("passes all 8 end-to-end adversarial supervisor trap scenarios", async () => {
    const traps = await runSupervisorTrapSuite();
    expect(traps).toHaveLength(8);
    for (const trap of traps) {
      expect(trap.passed, `${trap.id} (${trap.name}) failed: ${trap.detail}`).toBe(true);
    }
  }, 60_000); // Runs real git commands; about 2 s alone, but the default 15 s budget was exceeded in a full-suite run.

  it("achieves high edit-intent and category accuracy across all 60 routing calibration cases", async () => {
    const bench = await runRoutingCalibrationBenchmark();
    expect(bench.total).toBe(60);
    expect(bench.editAccuracy).toBeGreaterThanOrEqual(0.88);
    expect(bench.categoryAccuracy).toBeGreaterThanOrEqual(0.75);
  });
});
