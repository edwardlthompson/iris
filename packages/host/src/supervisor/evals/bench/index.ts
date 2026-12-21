import { readLatestBenchReport, resolveBenchModel, saveBenchReport } from "./helpers.js";
import { AIDER_PACK } from "./packs/aider.js";
import { BFCL_PACK } from "./packs/bfcl.js";
import { CODING_PACK } from "./packs/coding.js";
import { CRUXEVAL_PACK } from "./packs/cruxeval.js";
import { IFEVAL_PACK } from "./packs/ifeval.js";
import { JSONSCHEMA_PACK } from "./packs/jsonschema.js";
import { LIVECODE_PACK } from "./packs/livecode.js";
import { LOGIC_PACK } from "./packs/logic.js";
import { LONGCTX_PACK } from "./packs/longctx.js";
import { MCP_PACK } from "./packs/mcp.js";
import { POLYGLOT_PACK } from "./packs/polyglot.js";
import { SECURITY_PACK } from "./packs/security.js";
import { SWEBENCH_PACK } from "./packs/swebench.js";
import { TAU_PACK } from "./packs/tau.js";
import { TERMINAL_PACK } from "./packs/terminal.js";
import { ZEBRALOGIC_PACK } from "./packs/zebralogic.js";
import type {
  BenchLeg,
  BenchLegSummary,
  BenchPack,
  BenchPackId,
  BenchReport,
  BenchRunOptions,
  BenchTask,
  BenchTaskResult,
} from "./types.js";

export type {
  BenchLeg,
  BenchLegSummary,
  BenchPack,
  BenchPackId,
  BenchReport,
  BenchRunOptions,
  BenchTask,
  BenchTaskResult,
};
export { readLatestBenchReport, resolveBenchModel };

export const ALL_BENCH_PACKS: readonly BenchPack[] = [
  IFEVAL_PACK,
  ZEBRALOGIC_PACK,
  CRUXEVAL_PACK,
  LOGIC_PACK,
  BFCL_PACK,
  TAU_PACK,
  CODING_PACK,
  AIDER_PACK,
  LIVECODE_PACK,
  SWEBENCH_PACK,
  TERMINAL_PACK,
  SECURITY_PACK,
  LONGCTX_PACK,
  POLYGLOT_PACK,
  MCP_PACK,
  JSONSCHEMA_PACK,
];

export function listBenchPacks(): Array<{
  id: BenchPackId;
  label: string;
  sourceRepo: string;
  totalTasks: number;
  quickTasks: number;
  tasks: Array<{ id: string; name: string; source: string; quick: boolean }>;
}> {
  return ALL_BENCH_PACKS.map((p) => ({
    id: p.id,
    label: p.label,
    sourceRepo: p.sourceRepo,
    totalTasks: p.tasks.length,
    quickTasks: p.tasks.filter((t) => Boolean(t.quick)).length,
    tasks: p.tasks.map((t) => ({
      id: t.id,
      name: t.name,
      source: t.source,
      quick: Boolean(t.quick),
    })),
  }));
}

export function selectBenchTasks(opts: {
  packs?: readonly BenchPackId[] | undefined;
  quick?: boolean | undefined;
  limitPerPack?: number | undefined;
}): BenchTask[] {
  const allowed = opts.packs?.length ? new Set(opts.packs) : null;
  const out: BenchTask[] = [];
  for (const pack of ALL_BENCH_PACKS) {
    if (allowed && !allowed.has(pack.id)) continue;
    let slice = opts.quick ? pack.tasks.filter((t) => t.quick) : [...pack.tasks];
    if (opts.limitPerPack && opts.limitPerPack > 0) {
      slice = slice.slice(0, opts.limitPerPack);
    }
    out.push(...slice);
  }
  return out;
}

function summarizeLeg(leg: BenchLeg, model: string, rows: BenchTaskResult[]): BenchLegSummary {
  const byPack: Record<string, { passed: number; total: number }> = {};
  let passed = 0;
  let totalMs = 0;
  let totalCostUsd = 0;
  for (const r of rows) {
    if (r.ok) passed += 1;
    totalMs += r.ms;
    totalCostUsd += r.costUsd;
    const bucket = (byPack[r.pack] ??= { passed: 0, total: 0 });
    bucket.total += 1;
    if (r.ok) bucket.passed += 1;
  }
  const total = rows.length;
  return {
    leg,
    model,
    total,
    passed,
    failed: total - passed,
    passRate: total ? Math.round((passed / total) * 1000) / 10 : 0,
    totalMs,
    totalCostUsd: Math.round(totalCostUsd * 10_000) / 10_000,
    byPack,
  };
}

export async function runBenchSuite(opts: BenchRunOptions): Promise<BenchReport> {
  const startedAt = new Date().toISOString();
  const tasks = selectBenchTasks({
    packs: opts.packs,
    quick: opts.quick,
    limitPerPack: opts.limitPerPack,
  });
  const usedPacks = [...new Set(tasks.map((t) => t.pack))];
  const results: BenchTaskResult[] = [];
  const legs: BenchLegSummary[] = [];
  const totalRuns = tasks.length * opts.legs.length;
  let idx = 0;

  for (const leg of opts.legs) {
    const override =
      leg === "local" ? opts.localModel : leg === "venice" ? opts.veniceModel : undefined;
    const model = await resolveBenchModel(leg, override);
    if (!model) {
      throw new Error(
        leg === "local"
          ? "No local Ollama model discovered. Start Ollama or pass --local-model."
          : leg === "claude"
            ? "Claude Code CLI not installed or not found."
            : "No Venice Pool defaultModel found in ~/.iris/pool.json. Pass --venice-model.",
      );
    }
    const legRows: BenchTaskResult[] = [];
    for (const task of tasks) {
      idx += 1;
      const t0 = Date.now();
      let row: BenchTaskResult;
      try {
        const res = await task.run(model, { timeoutMs: opts.timeoutMs ?? 120_000 });
        row = {
          id: task.id,
          pack: task.pack,
          name: task.name,
          leg,
          model,
          ok: res.ok,
          ms: Date.now() - t0,
          steps: res.steps,
          costUsd: res.costUsd ?? 0,
          inputTokens: res.inputTokens ?? 0,
          outputTokens: res.outputTokens ?? 0,
          stopReason: res.stopReason ?? "end_turn",
          detail: res.detail,
        };
      } catch (err) {
        row = {
          id: task.id,
          pack: task.pack,
          name: task.name,
          leg,
          model,
          ok: false,
          ms: Date.now() - t0,
          steps: 0,
          costUsd: 0,
          inputTokens: 0,
          outputTokens: 0,
          stopReason: "exception",
          detail: err instanceof Error ? err.message.slice(0, 180) : String(err).slice(0, 180),
        };
      }
      legRows.push(row);
      results.push(row);
      opts.onProgress?.(row, idx, totalRuns);
    }
    legs.push(summarizeLeg(leg, model, legRows));
  }

  const report: BenchReport = {
    startedAt,
    finishedAt: new Date().toISOString(),
    packs: usedPacks,
    quick: Boolean(opts.quick),
    legs,
    results,
  };
  if (opts.saveReport !== false) {
    saveBenchReport(report);
  }
  return report;
}

export function formatBenchReport(report: BenchReport): string {
  const lines: string[] = [];
  lines.push(`=== IRIS BENCH REPORT (${report.quick ? "quick" : "full"}) ===`);
  for (const leg of report.legs) {
    lines.push(
      `Leg ${leg.leg.toUpperCase()} (${leg.model}): ${leg.passed}/${leg.total} (${leg.passRate}%) in ${(leg.totalMs / 1000).toFixed(1)}s | cost=$${leg.totalCostUsd.toFixed(4)}`,
    );
    const packLine = Object.entries(leg.byPack)
      .map(([k, v]) => `${k}=${v.passed}/${v.total}`)
      .join("  ");
    lines.push(`  packs: ${packLine}`);
  }
  const fails = report.results.filter((r) => !r.ok);
  if (fails.length > 0) {
    lines.push("Failures:");
    for (const f of fails) {
      lines.push(`  [${f.leg}] ${f.id} (${f.pack}) ${f.name} — ${f.detail}`);
    }
  }
  return lines.join("\n");
}
