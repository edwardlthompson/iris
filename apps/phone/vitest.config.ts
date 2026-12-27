import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

// The same guard as the root config. A run started from this folder does not read the root config, so without this it
// could write into the owner's ~/.iris. Each run gets its own empty home unless one is set, removed when the run exits.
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
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    ...(process.platform === "win32" ? { pool: "threads", maxWorkers: 2 } : {}),
  },
});
