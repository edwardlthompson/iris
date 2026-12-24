import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The Iris repository root, found from this file's place in packages/host. The source (src/) and the build (dist/)
 * both sit two folders below packages/host, so the same relative path finds the repository from either one.
 */
export function irisRepoRoot(): string {
  return fileURLToPath(new URL("../../../", import.meta.url));
}

/**
 * The benchmark job. It checks the snapshot's age itself and skips when the snapshot is under 24 hours old.
 * The host used to build this path from the folder it was started in, which pointed outside the repository when that
 * folder was the repository root, so the refresh failed with its output ignored.
 */
export function benchmarkRefreshScript(): string {
  return join(irisRepoRoot(), "scripts", "refresh-benchmarks.mjs");
}

/**
 * How often the host runs the benchmark job. The job skips itself while the snapshot is under 24 hours old, so an
 * hourly check costs nothing on a fresh day, and a failed download is retried within the hour, not the next day.
 */
export const BENCHMARK_CHECK_INTERVAL_MS = 60 * 60 * 1000;
