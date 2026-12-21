import { probeAllCliBoundaries } from "./cli-boundary.js";
import { formatBenchReport, listBenchPacks, runBenchSuite } from "./index.js";
import { runOllamaTelemetryProbe } from "./ollama-telemetry.js";
import { ALL_PACK_IDS, type BenchLeg, type BenchPackId } from "./types.js";

export interface ParsedBenchArgs {
  legs: BenchLeg[];
  packs?: BenchPackId[] | undefined;
  quick: boolean;
  limitPerPack?: number | undefined;
  localModel?: string | undefined;
  veniceModel?: string | undefined;
  timeoutMs?: number | undefined;
  json: boolean;
  list: boolean;
  probeClis: boolean;
  ollamaTelemetry: boolean;
}

export function parseBenchArgs(argv: readonly string[]): ParsedBenchArgs {
  let legRaw = "local";
  let packs: BenchPackId[] | undefined;
  let quick = false;
  let limitPerPack: number | undefined;
  let localModel: string | undefined;
  let veniceModel: string | undefined;
  let timeoutMs: number | undefined;
  let json = false;
  let list = false;
  let probeClis = false;
  let ollamaTelemetry = false;

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--leg" && argv[i + 1]) {
      legRaw = argv[++i]!.toLowerCase();
    } else if (a === "--pack" && argv[i + 1]) {
      const raw = argv[++i]!.toLowerCase();
      if (raw !== "all") {
        packs = raw
          .split(",")
          .map((s) => s.trim())
          .filter((s): s is BenchPackId => (ALL_PACK_IDS as readonly string[]).includes(s));
        if (packs.length === 0) {
          throw new Error(`Unknown pack(s): ${raw}. Valid: all,${ALL_PACK_IDS.join(",")}`);
        }
      }
    } else if (a === "--local-model" && argv[i + 1]) {
      localModel = argv[++i];
    } else if (a === "--venice-model" && argv[i + 1]) {
      veniceModel = argv[++i];
    } else if (a === "--limit" && argv[i + 1]) {
      limitPerPack = Number(argv[++i]);
    } else if (a === "--timeout-ms" && argv[i + 1]) {
      timeoutMs = Number(argv[++i]);
    } else if (a === "--quick") {
      quick = true;
    } else if (a === "--json") {
      json = true;
    } else if (a === "--list") {
      list = true;
    } else if (a === "--probe-clis") {
      probeClis = true;
    } else if (a === "--ollama-telemetry") {
      ollamaTelemetry = true;
    }
  }

  const legs: BenchLeg[] =
    legRaw === "all"
      ? ["local", "venice", "claude"]
      : legRaw === "both"
        ? ["local", "venice"]
        : legRaw === "claude"
          ? ["claude"]
          : legRaw === "venice"
            ? ["venice"]
            : ["local"];

  return {
    legs,
    packs,
    quick,
    limitPerPack,
    localModel,
    veniceModel,
    timeoutMs,
    json,
    list,
    probeClis,
    ollamaTelemetry,
  };
}

async function main(): Promise<void> {
  const args = parseBenchArgs(process.argv.slice(2));
  if (args.probeClis) {
    const rows = await probeAllCliBoundaries();
    console.log(
      args.json
        ? JSON.stringify(rows, null, 2)
        : rows
            .map(
              (r) =>
                `${r.leg.padEnd(14)} installed=${String(r.installed).padEnd(5)} version=${String(r.version ?? "-").padEnd(24)} ${r.detail}`,
            )
            .join("\n"),
    );
    return;
  }
  if (args.ollamaTelemetry) {
    const row = await runOllamaTelemetryProbe(args.localModel);
    console.log(JSON.stringify(row, null, 2));
    return;
  }
  if (args.list) {
    const packs = listBenchPacks();
    if (args.json) {
      console.log(JSON.stringify(packs, null, 2));
    } else {
      let total = 0;
      let quick = 0;
      for (const p of packs) {
        total += p.totalTasks;
        quick += p.quickTasks;
        console.log(
          `${p.id.padEnd(11)} ${String(p.totalTasks).padStart(2)} tasks (${p.quickTasks} quick)  — ${p.label} [${p.sourceRepo}]`,
        );
      }
      console.log(`TOTAL: ${total} tasks (${quick} quick) across ${packs.length} packs.`);
    }
    return;
  }

  const report = await runBenchSuite({
    legs: args.legs,
    packs: args.packs,
    quick: args.quick,
    limitPerPack: args.limitPerPack,
    localModel: args.localModel,
    veniceModel: args.veniceModel,
    timeoutMs: args.timeoutMs,
    onProgress: args.json
      ? undefined
      : (r, idx, total) => {
          console.log(
            `[${idx}/${total}] [${r.leg}] [${r.ok ? "PASS" : "FAIL"}] ${r.id} (${r.pack}) ${r.name} [${r.ms}ms, ${r.steps}s, $${r.costUsd.toFixed(4)}] — ${r.detail}`,
          );
        },
  });

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\n${formatBenchReport(report)}`);
  }
  const anyFail = report.legs.some((l) => l.failed > 0);
  if (anyFail) process.exitCode = 1;
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` ||
  process.argv[1]?.endsWith("eval-bench-cli.js")
) {
  void main();
}
