import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { claudeCliStatus, createCliClaudeRuntime } from "@iris/adapter-claude";
import { estimateTurnCostUsd } from "../../../cost-estimate.js";
import { discoverLocalModels } from "../../../ollama-native.js";
import { runPoolTurn } from "../../../pool-runtime.js";
import type { BenchCheckResult, BenchLeg, BenchReport } from "./types.js";

export const NO_FILE_TOOLS = [
  "write_file",
  "edit_file",
  "delete_file",
  "propose_command",
  "read_file",
  "list_files",
  "grep_search",
] as const;

export function benchReportPath(): string {
  const home = process.env.IRIS_HOME || join(homedir(), ".iris");
  return join(home, "bench-reports", "latest.json");
}

export function saveBenchReport(report: BenchReport): string {
  const target = benchReportPath();
  mkdirSync(join(target, ".."), { recursive: true });
  writeFileSync(target, JSON.stringify(report, null, 2), "utf8");
  return target;
}

export function readLatestBenchReport(): BenchReport | null {
  const target = benchReportPath();
  if (!existsSync(target)) return null;
  try {
    return JSON.parse(readFileSync(target, "utf8")) as BenchReport;
  } catch {
    return null;
  }
}

export function initGit(dir: string): void {
  execFileSync("git", ["init", "-q"], { cwd: dir, windowsHide: true, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "bench@iris.local"], {
    cwd: dir,
    windowsHide: true,
    stdio: "ignore",
  });
  execFileSync("git", ["config", "user.name", "Iris Bench"], {
    cwd: dir,
    windowsHide: true,
    stdio: "ignore",
  });
  execFileSync("git", ["add", "."], { cwd: dir, windowsHide: true, stdio: "ignore" });
  execFileSync("git", ["commit", "-q", "-m", "init"], {
    cwd: dir,
    windowsHide: true,
    stdio: "ignore",
  });
}

export function withBenchDir<T>(label: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const safe = label.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "t";
  const dir = mkdtempSync(join(tmpdir(), `iris-bench-${safe}-`));
  return fn(dir).finally(() => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup lock */
    }
  });
}

export function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
}

export function runNodeTest(dir: string, file = "test.mjs"): { ok: boolean; msg: string } {
  try {
    const out = execFileSync(process.execPath, [file], {
      cwd: dir,
      encoding: "utf8",
      windowsHide: true,
      timeout: 8_000,
    }).trim();
    return { ok: true, msg: out };
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message?: string };
    const text = (err.stderr || err.stdout || err.message || "").trim().replace(/\s+/g, " ");
    return { ok: false, msg: text.slice(0, 180) };
  }
}

export function findTscBin(): string {
  const candidates = [
    resolve(process.cwd(), "node_modules/typescript/bin/tsc"),
    resolve(process.cwd(), "../../node_modules/typescript/bin/tsc"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return "tsc";
}

export function runTscCheck(dir: string): { ok: boolean; msg: string } {
  const tsc = findTscBin();
  try {
    if (tsc === "tsc") {
      execFileSync("tsc", ["--noEmit"], {
        cwd: dir,
        encoding: "utf8",
        windowsHide: true,
        timeout: 15_000,
      });
    } else {
      execFileSync(process.execPath, [tsc, "--noEmit"], {
        cwd: dir,
        encoding: "utf8",
        windowsHide: true,
        timeout: 15_000,
      });
    }
    return { ok: true, msg: "TSC_OK" };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    const text = (err.stdout || err.stderr || err.message || "").trim().replace(/\s+/g, " ");
    return { ok: false, msg: text.slice(0, 200) };
  }
}

export async function runClaudeBenchTurn(
  prompt: string,
  opts: {
    cwd: string;
    noTools?: boolean | undefined;
    timeoutMs?: number | undefined;
  },
): Promise<{
  text: string;
  steps: string[];
  stopReason: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}> {
  const runtime = createCliClaudeRuntime();
  const ac = new AbortController();
  const timer = opts.timeoutMs ? setTimeout(() => ac.abort(), opts.timeoutMs) : undefined;
  const steps: string[] = [];
  let text = "";
  let stopReason = "end_turn";
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let costUsd = 0;
  const effectivePrompt = opts.noTools
    ? `${prompt}\n\n(Do not call any tools or read/write files for this turn.)`
    : prompt;
  try {
    for await (const msg of runtime.query(effectivePrompt, {
      cwd: opts.cwd,
      permissionMode: "bypassPermissions",
      signal: ac.signal,
    })) {
      if (msg.type === "assistant" && msg.text) {
        text = msg.text;
      } else if (msg.type === "tool_use") {
        const arg =
          typeof msg.input.file_path === "string"
            ? msg.input.file_path
            : typeof msg.input.command === "string"
              ? msg.input.command.slice(0, 60)
              : "";
        steps.push(arg ? `${msg.name}: ${arg}` : msg.name);
      } else if (msg.type === "result") {
        stopReason = msg.stopReason;
        if (msg.text) text = msg.text;
        if (msg.usage) {
          inputTokens += msg.usage.inputTokens;
          outputTokens += msg.usage.outputTokens;
          cacheReadTokens += msg.usage.cacheReadTokens ?? 0;
          cacheWriteTokens += msg.usage.cacheWriteTokens ?? 0;
        }
      }
    }
    costUsd = estimateTurnCostUsd({
      model: "claude-sonnet-5-5",
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
    });
    return { text, steps, stopReason, costUsd, inputTokens, outputTokens };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runPoolBenchTurn(
  prompt: string,
  model: string,
  opts: {
    cwd: string;
    chatOnly?: boolean | undefined;
    noTools?: boolean | undefined;
    maxToolSteps?: number | undefined;
    timeoutMs?: number | undefined;
  },
): Promise<{
  text: string;
  steps: string[];
  stopReason: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}> {
  if (model === "cli:claude") {
    return runClaudeBenchTurn(prompt, opts);
  }
  const run = runPoolTurn(prompt, model, {
    cwd: opts.cwd,
    turbo: true,
    skipRepoContext: true,
    skipUserProfile: true,
    chatOnly: opts.chatOnly,
    maxToolSteps: opts.maxToolSteps,
    omitTools: opts.noTools ? [...NO_FILE_TOOLS] : undefined,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const out = opts.timeoutMs
      ? await Promise.race([
          run,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`timeout after ${opts.timeoutMs}ms`)),
              opts.timeoutMs,
            );
          }),
        ])
      : await run;
    return {
      text: out.text,
      steps: out.steps,
      stopReason: out.stopReason ?? "end_turn",
      costUsd: out.usage?.costUsd ?? 0,
      inputTokens: out.usage?.inputTokens ?? 0,
      outputTokens: out.usage?.outputTokens ?? 0,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function fromTurn(
  ok: boolean,
  detail: string,
  out: {
    steps: string[];
    stopReason: string;
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
  },
): BenchCheckResult {
  return {
    ok,
    steps: out.steps.length,
    detail,
    stopReason: out.stopReason,
    costUsd: out.costUsd,
    inputTokens: out.inputTokens,
    outputTokens: out.outputTokens,
    stepLog: out.steps,
  };
}

export function readConfiguredVeniceModel(): string | null {
  const home = process.env.IRIS_HOME || join(homedir(), ".iris");
  const poolPath = join(home, "pool.json");
  if (!existsSync(poolPath)) return null;
  try {
    const doc = JSON.parse(readFileSync(poolPath, "utf8")) as { defaultModel?: string };
    const m = doc.defaultModel?.trim();
    if (!m) return null;
    return m.startsWith("pool:") ? m : `pool:${m}`;
  } catch {
    return null;
  }
}

export async function resolveBenchModel(
  leg: BenchLeg,
  override?: string | undefined,
): Promise<string | null> {
  if (override?.trim()) {
    const raw = override.trim();
    if (leg === "venice" && !raw.startsWith("pool:")) return `pool:${raw}`;
    return raw;
  }
  if (leg === "local") {
    const models = await discoverLocalModels();
    return models[0] ?? null;
  }
  if (leg === "claude") {
    const st = await claudeCliStatus().catch(() => ({ installed: false, loggedIn: false }));
    return st.installed ? "cli:claude" : null;
  }
  return readConfiguredVeniceModel();
}
