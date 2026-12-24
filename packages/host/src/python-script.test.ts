import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Rule R-13 (docs/IRIS_RULES.md): a script reads a name only after it has assigned that name on every path. The local
// compute probe bound `mcp` only inside its JSON branch and read it on the text path, which failed with
// UnboundLocalError. The test runs the script on both output paths. It is skipped when no Python 3 is found; set
// IRIS_PYTHON to the interpreter to run it.

const SCRIPT = fileURLToPath(new URL("../../../scripts/check_local_compute.py", import.meta.url));

function findPython(): string | null {
  for (const candidate of [process.env.IRIS_PYTHON, "python", "python3"]) {
    if (!candidate) continue;
    const probe = spawnSync(candidate, ["--version"], { encoding: "utf8", timeout: 15_000 });
    if (probe.status === 0 && /Python 3/.test(`${probe.stdout}${probe.stderr}`)) return candidate;
  }
  return null;
}

const python = findPython();

describe("check_local_compute.py runs on both output paths (R-13)", () => {
  it.skipIf(python === null)(
    "the text path and the JSON path finish without an unbound name or a traceback",
    () => {
      for (const args of [[], ["--json"]]) {
        const label = args.join(" ") || "(text)";
        const run = spawnSync(python!, [SCRIPT, ...args], { encoding: "utf8", timeout: 120_000 });
        const output = `${run.stdout}${run.stderr}`;
        expect(run.error, label).toBeUndefined();
        expect(output, label).not.toMatch(/UnboundLocalError|Traceback/);
      }
    },
    240_000,
  );
});
