import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Rule R-02 (docs/IRIS_RULES.md): a file operation on safety state (run registry, checkpoints, credentials, the
// spend ledger, the device list) never fails silently. An empty catch hides the failure from the owner, so each
// such catch must log, return a failure, or rethrow.

const SRC = fileURLToPath(new URL(".", import.meta.url));

const SAFETY_STATE_MODULES = [
  "inflight-runs.ts",
  "checkpoints.ts",
  "supervisor/checkpoint.ts",
  "cli-run-registry.ts",
  "devices.ts",
  "github-auth.ts",
  "cost-ledger.ts",
  "bot-run.ts",
];

/** A catch block whose body is empty or holds only comments. */
const EMPTY_CATCH = /catch\s*(?:\([^)]*\))?\s*\{(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*)*\}/g;

/**
 * An empty catch is allowed only when its comment says why ignoring the error is safe, in the form
 * `best-effort: <reason>`. Anything else is a silent failure.
 */
function silentCatchLines(file: string): number[] {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(EMPTY_CATCH)]
    .filter((m) => !m[0].includes("best-effort:"))
    .map((m) => text.slice(0, m.index).split("\n").length);
}

describe("safety-state modules never swallow a file error silently", () => {
  for (const name of SAFETY_STATE_MODULES) {
    it(`${name} has no empty catch block`, () => {
      const file = join(SRC, name);
      expect(existsSync(file), `${name} is listed in the rule but does not exist`).toBe(true);
      expect(silentCatchLines(file), `silent catch in ${name} at these lines`).toEqual([]);
    });
  }
});
