import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// The same guard as the root config. A run started from this folder does not read the root config, so without this it
// writes into the owner's ~/.iris (Dec 2026: a run from here wrote run, turbo-decision and restart records into it).
// Each run gets its own empty home unless one is set, and the home is removed when the run exits.
if (!process.env.IRIS_HOME) {
  const home = mkdtempSync(path.join(os.tmpdir(), "iris-test-home-"));
  process.env.IRIS_HOME = home;
  process.on("exit", () => {
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // A file that a stopped test process still holds stays until the next run's cleanup.
    }
  });
}

export default defineConfig({
  resolve: {
    alias: {
      "@iris/usage": path.join(root, "packages/usage/src/index.ts"),
      "@iris/adapter-cloud": path.join(root, "packages/adapter-cloud/src/index.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // The same timeout and worker cap as the root config. The 5 s default starves the socket and spawn tests under load.
    testTimeout: 15_000,
    maxWorkers: Math.min(12, Math.max(2, Math.floor(os.availableParallelism() / 2))),
  },
});
