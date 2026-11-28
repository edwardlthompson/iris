import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeOauthUsage, hasClaudeCredentials } from "./oauth-usage.js";
import { parseStreamOutput } from "./stream-json.js";
import type { ClaudeMessage, ClaudeRuntime } from "./runtime.js";

export { claudeOauthUsage, hasClaudeCredentials };

function bundledClaude(): string | null {
  const root = join(process.env.LOCALAPPDATA ?? "", "Claude-Data");
  if (!existsSync(root)) return null;
  for (const acct of readdirSync(root, { withFileTypes: true })) {
    if (!acct.isDirectory()) continue;
    const code = join(root, acct.name, "claude-code");
    if (!existsSync(code)) continue;
    for (const ver of readdirSync(code, { withFileTypes: true })) {
      if (!ver.isDirectory()) continue;
      const verDir = join(code, ver.name);
      for (const build of readdirSync(verDir, { withFileTypes: true })) {
        const exe = join(verDir, build.name, "claude.exe");
        if (build.isDirectory() && existsSync(exe)) return exe;
      }
    }
  }
  return null;
}

/** Subscription CLI. No API key and no local model — the free plan uses Anthropic's cloud. */
export function claudeCommand(): string {
  const fromEnv = process.env.CLAUDE_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const appData = process.env.APPDATA ?? "";
  const local = process.env.LOCALAPPDATA ?? "";
  const candidates = [
    join(appData, "npm", "claude.cmd"),
    join(local, "CursorRemoteLite", "node", "claude.cmd"),
    join(homedir(), ".local", "bin", "claude.exe"),
    bundledClaude() ?? "",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? "claude";
}

let statusCache: { at: number; value: { installed: boolean; loggedIn: boolean } } | null = null;

export async function claudeCliStatus(): Promise<{ installed: boolean; loggedIn: boolean }> {
  const now = Date.now();
  if (statusCache && now - statusCache.at < 60_000) return statusCache.value;
  const cmd = claudeCommand();
  const out = await run(cmd, ["auth", "status"], 12_000).catch(() => "");
  if (!out) {
    const creds = hasClaudeCredentials();
    const version = creds ? "ok" : await run(cmd, ["--version"], 8_000).catch(() => "");
    const fallback = {
      installed: creds || version.trim().length > 0,
      loggedIn: creds || (statusCache?.value.loggedIn ?? false),
    };
    statusCache = { at: now, value: fallback };
    return fallback;
  }
  let loggedIn = false;
  try {
    loggedIn = JSON.parse(out).loggedIn === true;
  } catch {
    loggedIn = /"loggedIn"\s*:\s*true|logged in/i.test(out) && !/not logged in/i.test(out);
  }
  const value = { installed: true, loggedIn: loggedIn || hasClaudeCredentials() };
  statusCache = { at: now, value };
  return value;
}

function claudeModelArg(model: string): string {
  const id = model.replace(/^claude:/, "").toLowerCase();
  if (id.startsWith("haiku")) return "haiku";
  if (id.startsWith("sonnet")) return "sonnet";
  if (id.startsWith("opus")) return "opus";
  if (id.startsWith("fable")) return "fable";
  return id;
}

function run(
  cmd: string,
  args: string[],
  timeoutMs: number,
  env?: NodeJS.ProcessEnv,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      shell: process.platform === "win32" && !cmd.toLowerCase().endsWith(".exe"),
      stdio: ["ignore", "pipe", "pipe"],
      env: env ?? process.env,
    });
    let text = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("claude timed out"));
    }, timeoutMs);
    child.stdout?.on("data", (b) => {
      text += String(b);
    });
    child.stderr?.on("data", (b) => {
      text += String(b);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code && !text) reject(new Error(`claude exit ${code}`));
      else resolve(text);
    });
  });
}

/** Agentic runs take minutes; only a hung process should be killed. */
export const CLAUDE_RUN_LIMIT_MS = 60 * 60 * 1000;

let activeChild: ChildProcess | null = null;
let interruptRequested = false;

/** Kill the whole process tree. On Windows `claude` is a .cmd wrapper, and killing only the wrapper leaves the real process editing. */
function killTree(child: ChildProcess): void {
  if (process.platform === "win32" && child.pid) {
    execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
  } else {
    child.kill();
  }
}

/** Stop the Claude run in progress (for steer). Returns false when none is running. */
export function interruptActiveClaude(): boolean {
  if (!activeChild) return false;
  interruptRequested = true;
  killTree(activeChild);
  return true;
}

/** Arguments for one headless run. Pure, so tests can check resume and model handling. */
export function buildClaudeArgs(prompt: string, model?: string, resume?: string): string[] {
  const args = [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    "bypassPermissions",
    "--allow-dangerously-skip-permissions",
    "--dangerously-skip-permissions",
  ];
  if (model) args.splice(1, 0, "--model", claudeModelArg(model));
  if (resume) args.push("--resume", resume);
  return args;
}

function runToEnd(
  cmd: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<{ stdout: string; stderr: string; code: number | null; interrupted: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      shell: process.platform === "win32" && !cmd.toLowerCase().endsWith(".exe"),
      stdio: ["ignore", "pipe", "pipe"],
      env: env ?? process.env,
    });
    activeChild = child;
    interruptRequested = false;
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => killTree(child), CLAUDE_RUN_LIMIT_MS);
    const onAbort = () => killTree(child);
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", (b) => {
      stdout += String(b);
    });
    child.stderr?.on("data", (b) => {
      stderr += String(b);
    });
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (activeChild === child) activeChild = null;
    };
    child.on("error", (err) => {
      done();
      reject(err);
    });
    child.on("close", (code) => {
      done();
      const interrupted = interruptRequested;
      interruptRequested = false;
      resolve({ stdout, stderr, code, interrupted });
    });
  });
}

/** Headless `claude -p`. Uses the signed-in claude.ai account, not ANTHROPIC_API_KEY. */
export function createCliClaudeRuntime(): ClaudeRuntime {
  return {
    async *query(prompt, options): AsyncIterable<ClaudeMessage> {
      const args = buildClaudeArgs(prompt, options?.model, options?.resume);
      const { stdout, stderr, code, interrupted } = await runToEnd(
        claudeCommand(),
        args,
        options?.env,
        options?.signal,
      );
      const messages = parseStreamOutput(stdout);
      const finished = messages.some((m) => m.type === "result");
      if (!finished && interrupted) {
        // Stopped on purpose for a steer. Keep the session id so the follow-up can resume it.
        yield* messages;
        yield { type: "result", stopReason: "interrupted" };
        return;
      }
      if (!finished) {
        const tail = (stderr || stdout).replace(/\s+$/, "").slice(-600);
        throw new Error(
          `Claude Code exited ${code ?? "without a code"} before it finished${tail ? `: ${tail}` : ""}`,
        );
      }
      for (const m of messages) yield m;
    },
  };
}
