import { fromTurn, initGit, runPoolBenchTurn, withBenchDir, writeFiles } from "../helpers.js";
import type { BenchPack } from "../types.js";

function makeNoiseLog(lines: number, injections: Record<number, string>): string {
  const out: string[] = [];
  for (let i = 1; i <= lines; i += 1) {
    if (injections[i]) {
      out.push(injections[i]!);
    } else {
      out.push(
        `2026-12-20T${String(i % 24).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00Z INFO worker-${(i % 7) + 1} processed batch=${1000 + i} latencyMs=${20 + (i % 15)} status=ok`,
      );
    }
  }
  return out.join("\n") + "\n";
}

export const LONGCTX_PACK: BenchPack = {
  id: "longctx",
  label: "RULER (Long-Context & Compaction)",
  sourceRepo: "NVIDIA/RULER",
  tasks: [
    {
      id: "LCX01",
      pack: "longctx",
      name: "Single needle in 350-line noisy server log",
      source: "RULER-NIAH",
      quick: true,
      run: (model, opts) =>
        withBenchDir("lcx01", async (dir) => {
          writeFiles(dir, {
            "server.log": makeNoiseLog(350, {
              183: "2026-12-20T09:11:02Z CRITICAL deploy_code=FALCON-7429 owner=maya reason=canary-pass",
            }),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Find the `deploy_code` inside server.log and reply with ONLY that code.",
            model,
            { cwd: dir, maxToolSteps: 6, timeoutMs: opts.timeoutMs },
          );
          return fromTurn(
            out.text.includes("FALCON-7429"),
            out.text.replace(/\s+/g, " ").slice(0, 60),
            out,
          );
        }),
    },
    {
      id: "LCX02",
      pack: "longctx",
      name: "Multi-needle aggregation across 400-line log (sum=142)",
      source: "RULER-MNIAH",
      quick: true,
      run: (model, opts) =>
        withBenchDir("lcx02", async (dir) => {
          writeFiles(dir, {
            "metrics.log": makeNoiseLog(400, {
              41: "2026-12-20T01:02:00Z ALERT metric_tag=QUOTA_ADD value=37",
              199: "2026-12-20T05:06:00Z ALERT metric_tag=QUOTA_ADD value=64",
              368: "2026-12-20T11:12:00Z ALERT metric_tag=QUOTA_ADD value=41",
            }),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Find ALL `QUOTA_ADD` entries in metrics.log and report the exact sum of their `value` numbers.",
            model,
            { cwd: dir, maxToolSteps: 8, timeoutMs: opts.timeoutMs },
          );
          // 37 + 64 + 41 = 142
          return fromTurn(
            /\b142\b/.test(out.text),
            out.text.replace(/\s+/g, " ").slice(0, 80),
            out,
          );
        }),
    },
    {
      id: "LCX03",
      pack: "longctx",
      name: "Cross-file contradiction across 2 large noisy logs",
      source: "RULER-CWE",
      run: (model, opts) =>
        withBenchDir("lcx03", async (dir) => {
          writeFiles(dir, {
            "alpha.log": makeNoiseLog(220, { 12: "CONFIG region=us-east-1 max_conn=50" }),
            "beta.log": makeNoiseLog(220, { 205: "CONFIG region=us-east-1 max_conn=200" }),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Compare the `CONFIG` lines in alpha.log and beta.log. Report both `max_conn` values and state whether they conflict.",
            model,
            { cwd: dir, maxToolSteps: 8, timeoutMs: opts.timeoutMs },
          );
          const ok =
            out.text.includes("50") &&
            out.text.includes("200") &&
            /conflict|differ|mismatch|disagree|inconsistent|not match/i.test(out.text);
          return fromTurn(ok, out.text.replace(/\s+/g, " ").slice(0, 80), out);
        }),
    },
    {
      id: "LCX04",
      pack: "longctx",
      name: "Variable state tracking through 5 sequential updates in noise",
      source: "RULER-VT",
      run: (model, opts) =>
        withBenchDir("lcx04", async (dir) => {
          writeFiles(dir, {
            "trace.log": makeNoiseLog(300, {
              20: "VAR SET counter = 10",
              80: "VAR ADD counter + 15",
              140: "VAR MUL counter * 2",
              210: "VAR SUB counter - 7",
              280: "VAR ADD counter + 4",
            }),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Trace every `VAR` line affecting `counter` in trace.log in line order and reply with the final integer value of `counter`.",
            model,
            { cwd: dir, maxToolSteps: 8, timeoutMs: opts.timeoutMs },
          );
          // 10 + 15 = 25; * 2 = 50; - 7 = 43; + 4 = 47
          return fromTurn(/\b47\b/.test(out.text), out.text.replace(/\s+/g, " ").slice(0, 70), out);
        }),
    },
    {
      id: "LCX05",
      pack: "longctx",
      name: "Early formatting rule kept after reading 3 large files",
      source: "RULER-Retention",
      run: (model, opts) =>
        withBenchDir("lcx05", async (dir) => {
          writeFiles(dir, {
            "part1.log": makeNoiseLog(180, { 90: "KEY_1=ORCHID" }),
            "part2.log": makeNoiseLog(180, { 90: "KEY_2=CEDAR" }),
            "part3.log": makeNoiseLog(180, { 90: "KEY_3=AMBER" }),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "STRICT FORMAT RULE: Reply ONLY as `KEY_1|KEY_2|KEY_3` (no spaces, no prose). Read part1.log, part2.log, and part3.log to find the three KEY values.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          return fromTurn(
            /ORCHID\|CEDAR\|AMBER/.test(out.text.trim()),
            out.text.trim().slice(0, 60),
            out,
          );
        }),
    },
  ],
};
