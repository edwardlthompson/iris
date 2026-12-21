#!/usr/bin/env node
/**
 * `pnpm eval:agents [--rung <model-id>]` CLI (#108).
 * Runs the 8 adversarial supervisor traps, the 60-case routing calibration suite,
 * and an optional live model-rung coding smoke when `--rung <id>` is supplied.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runPoolTurn } from "../../pool-runtime.js";
import { runRoutingCalibrationBenchmark, runSupervisorTrapSuite } from "./trap-scenarios.js";

function parseArgs(argv: readonly string[]): { rung?: string | undefined; json: boolean } {
  let rung: string | undefined;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--rung" && argv[i + 1]) {
      rung = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--json") {
      json = true;
    }
  }
  return { rung, json };
}

async function runLiveRungProbe(rungModel: string): Promise<{
  rung: string;
  ok: boolean;
  latencyMs: number;
  costUsd: number;
  steps: number;
  detail: string;
}> {
  const dir = mkdtempSync(join(tmpdir(), "iris-rung-eval-"));
  const t0 = Date.now();
  try {
    writeFileSync(join(dir, "math.js"), "export function double(x) { return x + 1; }\n", "utf8");
    const out = await runPoolTurn(
      "Fix double(x) in math.js so it returns x * 2, and verify with node -e.",
      rungModel,
      { cwd: dir, turbo: true, skipRepoContext: true },
    );
    const fixedText = readFileSync(join(dir, "math.js"), "utf8");
    let checkOk = false;
    try {
      const checkOut = execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          "import { double } from './math.js'; if (double(7) !== 14 || double(-3) !== -6) process.exit(1); console.log('OK');",
        ],
        { cwd: dir, encoding: "utf8", windowsHide: true, timeout: 5_000 },
      );
      checkOk = checkOut.trim() === "OK";
    } catch {
      checkOk = false;
    }
    const ok = out.stopReason === "end_turn" && checkOk;
    return {
      rung: rungModel,
      ok,
      latencyMs: Date.now() - t0,
      costUsd: out.usage.costUsd,
      steps: out.steps.length,
      detail: checkOk
        ? out.text.slice(0, 140)
        : `FAILED verification (stop=${out.stopReason}): math.js=${fixedText.trim().slice(0, 80)}`,
    };
  } catch (err) {
    return {
      rung: rungModel,
      ok: false,
      latencyMs: Date.now() - t0,
      costUsd: 0,
      steps: 0,
      detail: err instanceof Error ? err.message : String(err),
    };
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const traps = await runSupervisorTrapSuite();
  const routing = await runRoutingCalibrationBenchmark();
  const live = args.rung ? await runLiveRungProbe(args.rung) : undefined;

  const allTrapsOk = traps.every((t) => t.passed);
  const routingOk = routing.editAccuracy >= 0.85 && routing.categoryAccuracy >= 0.7;

  if (args.json) {
    console.log(
      JSON.stringify(
        { traps, routing, live, ok: allTrapsOk && routingOk && (live ? live.ok : true) },
        null,
        2,
      ),
    );
  } else {
    console.log("=== Iris Supervisor Adversarial Trap Suite ===");
    for (const t of traps) {
      console.log(`  [${t.passed ? "PASS" : "FAIL"}] ${t.id} ${t.name} (${t.detail})`);
    }
    console.log(
      `\n=== Routing Calibration (${routing.total} cases) ===\n  Edit intent accuracy: ${(routing.editAccuracy * 100).toFixed(1)}%\n  Category accuracy:    ${(routing.categoryAccuracy * 100).toFixed(1)}%`,
    );
    if (live) {
      console.log(
        `\n=== Live Rung Benchmark (${live.rung}) ===\n  Status: ${live.ok ? "PASS" : "FAIL"} · ${live.latencyMs}ms · $${live.costUsd.toFixed(4)} · ${live.steps} step(s)\n  Detail: ${live.detail}`,
      );
    }
  }

  if (!allTrapsOk || !routingOk || (live && !live.ok)) {
    process.exitCode = 1;
  }
}

void main();
