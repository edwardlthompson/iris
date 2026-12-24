import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BENCHMARK_CHECK_INTERVAL_MS,
  benchmarkRefreshScript,
  irisRepoRoot,
} from "./benchmark-refresh.js";

describe("the daily benchmark refresh", () => {
  it("is checked hourly, so a failed download is retried within the hour rather than the next day", () => {
    expect(BENCHMARK_CHECK_INTERVAL_MS).toBe(60 * 60 * 1000);
  });

  it("finds the refresh script from the package, not from the folder the host was started in", () => {
    expect(existsSync(benchmarkRefreshScript())).toBe(true);
  });

  it("points at the repository root, where the ladder snapshot lives", () => {
    expect(existsSync(join(irisRepoRoot(), "apps", "phone", "www", "ladder-snapshot.json"))).toBe(
      true,
    );
  });
});
