#!/usr/bin/env node
/**
 * Decode and prompt speed of two llama.cpp builds on one GGUF model (decision PK-3). It runs each build's llama-bench
 * with JSON output and writes one summary file. It measures decode only: no draft model is used, because no draft on
 * disk shares the target's tokenizer, so the speculative path cannot be measured here.
 *
 *   node scripts/llamacpp-bench.mjs --target <model.gguf> --build <dir with llama-bench.exe> --build <dir> [--reps 3] [--out <file.json>]
 *
 * The first --build is the older build; the second is the newer one. The changes are reported as a percentage.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Parses llama-bench's `-o json` array. A row with generated tokens is decode; one with prompt tokens is prompt. */
export function parseBenchJson(text) {
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw new Error("llama-bench output is not a JSON array");
  return rows.map((r) => ({
    kind: Number(r.n_gen) > 0 ? "decode" : "prompt",
    tokensPerSecond: Number(r.avg_ts),
    stddev: Number(r.stddev_ts),
    buildNumber: Number(r.build_number) || null,
  }));
}

/** One build's decode and prompt speeds, from its parsed rows. */
export function summarize(name, rows) {
  const decode = rows.find((r) => r.kind === "decode") ?? null;
  const prompt = rows.find((r) => r.kind === "prompt") ?? null;
  return {
    build: name,
    buildNumber: decode?.buildNumber ?? prompt?.buildNumber ?? null,
    decodeTps: decode ? decode.tokensPerSecond : null,
    decodeStddev: decode ? decode.stddev : null,
    promptTps: prompt ? prompt.tokensPerSecond : null,
  };
}

/** The change from the older build (a) to the newer build (b), in percent, rounded to one decimal. */
export function compareBuilds(a, b) {
  const pct = (x, y) => (x && y ? Math.round(((y - x) / x) * 1000) / 10 : null);
  return { decodeChangePct: pct(a.decodeTps, b.decodeTps), promptChangePct: pct(a.promptTps, b.promptTps) };
}

function parseArgs(argv) {
  const out = { target: null, builds: [], reps: 3, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--target") out.target = argv[++i];
    else if (a === "--build") out.builds.push(argv[++i]);
    else if (a === "--reps") out.reps = Number(argv[++i]);
    else if (a === "--out") out.out = argv[++i];
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!out.target) throw new Error("--target <model.gguf> is required");
  if (out.builds.length !== 2) throw new Error("give exactly two --build directories: the older build, then the newer");
  if (!Number.isInteger(out.reps) || out.reps < 1) throw new Error("--reps must be a whole number of at least 1");
  return out;
}

function runBuild(dir, target, reps) {
  const exe = join(resolve(dir), "llama-bench.exe");
  const run = spawnSync(exe, ["-m", resolve(target), "-p", "512", "-n", "128", "-r", String(reps), "-o", "json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 6 * 60 * 60 * 1000,
    windowsHide: true,
  });
  if (run.status !== 0) throw new Error(`llama-bench failed for ${basename(dir)} (exit ${run.status})`);
  return parseBenchJson(run.stdout);
}

function main(argv) {
  const args = parseArgs(argv);
  const [older, newer] = args.builds;
  const results = args.builds.map((dir) => ({ dir: basename(resolve(dir)), rows: runBuild(dir, args.target, args.reps) }));
  const summaries = results.map((r) => summarize(r.dir, r.rows));
  const change = compareBuilds(summaries[0], summaries[1]);
  const report = {
    measuredAt: new Date().toISOString(),
    target: basename(args.target),
    reps: args.reps,
    scope: "decode and prompt only; no draft model (the speculative path is not measured)",
    older: { dir: older, ...summaries[0] },
    newer: { dir: newer, ...summaries[1] },
    change,
  };
  const outFile = args.out ?? join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bench", `llamacpp-${Date.now()}.json`);
  mkdirSync(dirname(resolve(outFile)), { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`decode: ${summaries[0].decodeTps} -> ${summaries[1].decodeTps} tokens/s (${change.decodeChangePct}%)`);
  console.log(`prompt: ${summaries[0].promptTps} -> ${summaries[1].promptTps} tokens/s (${change.promptChangePct}%)`);
  console.log(`wrote ${resolve(outFile)}`);
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 2;
  }
}
