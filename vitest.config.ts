import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

const iris = (pkg: string) => path.resolve(__dirname, `packages/${pkg}/src/index.ts`);
const app = (name: string) => path.resolve(__dirname, `apps/${name}/src/index.ts`);

// The suite reads the shared workspace lock under IRIS_HOME (pool-tools and pool-features fail without it). Each run
// gets its own empty home unless one is set, so a clean run does not depend on this PC's ~/.iris. The home is removed
// when the run exits, so the temp folders do not pile up.
if (!process.env.IRIS_HOME) {
  const home = mkdtempSync(path.join(os.tmpdir(), "iris-test-home-"));
  process.env.IRIS_HOME = home;
  process.on("exit", () => {
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // A file that a stopped test process still holds stays until the next run's cleanup. The result is not affected.
    }
  });
}

export default defineConfig({
  resolve: {
    alias: {
      "@iris/protocol": iris("protocol"),
      "@iris/workspace": iris("workspace"),
      "@iris/host": iris("host"),
      "@iris/relay-core": iris("relay-core"),
      "@iris/adapter-acp": iris("adapter-acp"),
      "@iris/adapter-claude": iris("adapter-claude"),
      "@iris/adapter-antigravity": iris("adapter-antigravity"),
      "@iris/adapter-cursor": iris("adapter-cursor"),
      "@iris/adapter-cloud": iris("adapter-cloud"),
      "@iris/thread": iris("thread"),
      "@iris/ledger": iris("ledger"),
      "@iris/pool": iris("pool"),
      "@iris/router": iris("router"),
      "@iris/usage": iris("usage"),
      "@iris/handoff": iris("handoff"),
      "@iris/wizard": iris("wizard"),
      "@iris/plutus": iris("plutus"),
      "@iris/push": iris("push"),
      "@iris/remote": app("remote"),
      "@iris/phone": app("phone"),
    },
  },
  test: {
    include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts"],
    environment: "node",
    // Tests that spawn git or a CLI fake can pass the 5 s default while every core runs the full suite (Windows).
    testTimeout: 15_000,
    // Left at the default (one worker per core less one), the full run starves its own socket tests on a wide
    // machine: 31 workers on 32 cores made the pairing tests miss their 15 s limit. Half the cores, capped at 12,
    // keeps the run as fast (about 84 s either way) and the pairing tests stable.
    maxWorkers: Math.min(12, Math.max(2, Math.floor(os.availableParallelism() / 2))),
  },
});
