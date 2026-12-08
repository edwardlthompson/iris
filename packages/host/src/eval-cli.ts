import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { probePoolStatus, runPoolTurn } from "./pool-runtime.js";
import { readHarnessScores } from "./self-bench.js";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has("--report")) {
    console.log(JSON.stringify(readHarnessScores(), null, 2));
    return;
  }
  const status = await probePoolStatus({ fresh: true });
  if (!status.reachable || !status.models.length) {
    console.log("LiteLLM pool not reachable; showing stored harness scores:");
    console.log(JSON.stringify(readHarnessScores(), null, 2));
    return;
  }

  const targetModel =
    process.argv.find((a) => a.startsWith("--model="))?.slice(8) ||
    status.defaultModel ||
    status.models[0]!.id;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-live-eval-"));
  execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
  fs.writeFileSync(
    path.join(dir, "calc.js"),
    "export function add(a, b) {\n  return a - b;\n}\n",
    "utf8",
  );

  const started = Date.now();
  const out = await runPoolTurn(
    "Fix the bug in calc.js so add(a, b) returns a + b, then verify with node -e.",
    targetModel,
    { turbo: true, cwd: dir, maxToolSteps: 10 },
  );
  const content = fs.readFileSync(path.join(dir, "calc.js"), "utf8");
  const passed = content.includes("a + b");
  console.log(
    JSON.stringify(
      {
        model: out.model,
        passed,
        steps: out.steps.length,
        costUsd: out.usage.costUsd,
        elapsedMs: Date.now() - started,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
