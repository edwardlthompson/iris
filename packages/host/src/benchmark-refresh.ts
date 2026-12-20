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
 * The daily benchmark job. It checks the snapshot's age itself and skips when the snapshot is under 24 hours old.
 * The host used to build this path from the folder it was started in, which pointed outside the repository when that
 * folder was the repository root, so the refresh failed with its output ignored.
 */
export function benchmarkRefreshScript(): string {
  return join(irisRepoRoot(), "scripts", "refresh-benchmarks.mjs");
}
