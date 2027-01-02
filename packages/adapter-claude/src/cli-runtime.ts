import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeOauthUsage, hasClaudeCredentials } from "./oauth-usage.js";
import { createAgentParser, emitAgentEvent } from "./agent-events.js";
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
    join(homedir(), ".local", "bin", "claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    "/usr/bin/claude",
    bundledClaude() ?? "",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? "claude";
}

let statusCache: { at: number; value: { installed: boolean; loggedIn: boolean } } | null = null;

export function clearClaudeStatusCache(): void {
  statusCache = null;
}

/** Launches `claude auth login` so the user can reauthorize Claude Code CLI in the browser. */
export async function reauthClaudeCli(): Promise<{ ok: boolean; detail: string }> {
  clearClaudeStatusCache();
  const cmd = claudeCommand();
  try {
    const out = await run(cmd, ["auth", "login"], 120_000);
    clearClaudeStatusCache();
    const st = await claudeCliStatus();
    return {
      ok: st.loggedIn,
      detail: out.trim() || (st.loggedIn ? "Signed in" : "Login incomplete"),
    };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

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

/** Agentic runs can span an entire shift; only a hung/silent process should be killed. */
export const CLAUDE_RUN_LIMIT_MS = 12 * 60 * 60 * 1000;

/**
 * A run that prints nothing this long has most likely lost its model call (the request never returns), so Iris
 * stops it instead of waiting out the whole limit. Long tool/Gradle runs print when their result comes back.
 */
export const CLAUDE_IDLE_LIMIT_MS = 30 * 60 * 1000;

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

/** Arguments for one headless run. Prompt is passed over stdin (never via cmd.exe args) and respects permission mode. */
export function buildClaudeArgs(
  prompt: string,
  model?: string,
  resume?: string,
  opts?: {
    viaStdin?: boolean;
    permissionMode?: string;
    addDirs?: string[];
    mcpConfig?: string;
    allowedTools?: string[];
    effort?: string;
  },
): string[] {
  const args = [
    "-p",
    ...(opts?.viaStdin ? [] : [prompt]),
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--permission-mode",
    opts?.permissionMode ?? "acceptEdits",
  ];
  if (model) args.splice(1, 0, "--model", claudeModelArg(model));
  if (opts?.effort) args.push("--effort", opts.effort);
  if (resume) args.push("--resume", resume);
  // Extra folders Claude may read, such as the chat's attached images, which live outside the repo.
  for (const dir of opts?.addDirs ?? []) args.push("--add-dir", dir);
  // MCP servers for this run (the device tool). Last, so the variadic flags end before the next flag.
  if (opts?.mcpConfig) args.push("--mcp-config", opts.mcpConfig);
  if (opts?.allowedTools?.length) args.push("--allowedTools", ...opts.allowedTools);
  return args;
}

/**
 * Runs one command to its end. `onLine` gets each stdout line as it arrives. A run that prints nothing for
 * `idleMs` is stopped, and the result says so (`stalled`).
 */
/** The installed Claude Code's version (for example "2.1.331"), or null when it cannot be read. */
export async function claudeCliVersion(): Promise<string> {
  return run(claudeCommand(), ["--version"], 8_000);
}

export function runToEnd(
  cmd: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
  signal?: AbortSignal,
  onLine?: (line: string) => void,
  idleMs = CLAUDE_IDLE_LIMIT_MS,
  stdinText?: string,
  cwd?: string,
  runLimitMs = CLAUDE_RUN_LIMIT_MS,
): Promise<{
  stdout: string;
  stderr: string;
  code: number | null;
  interrupted: boolean;
  stalled: boolean;
  timedOut: boolean;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      shell: process.platform === "win32" && !cmd.toLowerCase().endsWith(".exe"),
      stdio: [stdinText !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
      env: env ?? process.env,
      ...(cwd ? { cwd } : {}),
    });
    if (stdinText !== undefined && child.stdin) {
      child.stdin.end(stdinText, "utf8");
    }
    activeChild = child;
    interruptRequested = false;
    let stdout = "";
    let stderr = "";
    let pending = "";
    const emitLines = (chunk: string) => {
      if (!onLine) return;
      pending += chunk;
      let cut = pending.indexOf("\n");
      while (cut >= 0) {
        const line = pending.slice(0, cut);
        pending = pending.slice(cut + 1);
        try {
          onLine(line);
        } catch {
          /* a bad line never stops the run */
        }
        cut = pending.indexOf("\n");
      }
    };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, runLimitMs);
    let stalled = false;
    const stall = () => {
      stalled = true;
      killTree(child);
    };
    let idle = setTimeout(stall, idleMs);
    const rearm = () => {
      clearTimeout(idle);
      idle = setTimeout(stall, idleMs);
    };
    const onAbort = () => killTree(child);
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", (b) => {
      const chunk = String(b);
      stdout += chunk;
      rearm();
      emitLines(chunk);
    });
    child.stderr?.on("data", (b) => {
      stderr += String(b);
    });
    const done = () => {
      clearTimeout(timer);
      clearTimeout(idle);
      signal?.removeEventListener("abort", onAbort);
      if (activeChild === child) activeChild = null;
    };
    child.on("error", (err) => {
      done();
      reject(err);
    });
    child.on("close", (code) => {
      done();
      if (pending) emitLines("\n");
      const interrupted = interruptRequested;
      interruptRequested = false;
      resolve({ stdout, stderr, code, interrupted, stalled, timedOut });
    });
  });
}

/**
 * Claude Code 2.1.346 and later exit 1 when a skill or custom command cannot build its prompt. Such a run is a
 * failure even when its stream still ends with a success result, so that result is marked as an error. A run that
 * was stopped on purpose for a steer keeps its result.
 */
export function markExitOneFailure(
  messages: ClaudeMessage[],
  code: number | null,
  interrupted: boolean,
): ClaudeMessage[] {
  if (code !== 1 || interrupted) return messages;
  return messages.map((m) =>
    m.type === "result" && m.stopReason === "submitted" ? { ...m, stopReason: "error:exit-1" } : m,
  );
}

/**
 * Builds a human-readable failure summary when Claude exits before emitting a `result` event,
 * avoiding raw truncated NDJSON fragments from `stream-json` stdout.
 */
export function summarizeClaudeFailureTail(stdout: string, stderr: string): string {
  const errText = stderr.replace(/\s+$/, "").trim();
  if (errText) return errText.slice(-600);
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  let sessionId = "";
  let lastNote = "";
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]!;
    try {
      const parsed = JSON.parse(line) as {
        session_id?: string;
        type?: string;
        task_description?: string;
        description?: string;
        message?: { content?: Array<{ type?: string; text?: string; name?: string }> };
      };
      if (!sessionId && typeof parsed.session_id === "string") sessionId = parsed.session_id;
      if (!lastNote) {
        if (parsed.description) lastNote = `last task: ${parsed.description}`;
        else if (parsed.task_description) lastNote = `last task: ${parsed.task_description}`;
        else if (Array.isArray(parsed.message?.content)) {
          const textPart = parsed.message.content.find((c) => c.type === "text" && c.text?.trim());
          if (textPart?.text) lastNote = textPart.text.trim();
        }
      }
      if (sessionId && lastNote) break;
    } catch {
      if (!lastNote && !line.trimStart().startsWith("{")) lastNote = line.trim();
    }
  }
  const bits = [];
  if (lastNote) bits.push(lastNote.slice(0, 400));
  if (sessionId) bits.push(`session ${sessionId}`);
  return bits.length ? bits.join(" · ") : stdout.replace(/\s+$/, "").slice(-400);
}

/** Headless `claude -p`. Uses the signed-in claude.ai account, not ANTHROPIC_API_KEY. */
export function createCliClaudeRuntime(): ClaudeRuntime {
  return {
    async *query(prompt, options): AsyncIterable<ClaudeMessage> {
      const args = buildClaudeArgs(prompt, options?.model, options?.resume, {
        viaStdin: true,
        ...(options?.permissionMode ? { permissionMode: options.permissionMode } : {}),
        ...(options?.addDirs?.length ? { addDirs: options.addDirs } : {}),
        ...(options?.mcpConfig ? { mcpConfig: options.mcpConfig } : {}),
        ...(options?.allowedTools?.length ? { allowedTools: options.allowedTools } : {}),
      });
      const parser = createAgentParser();
      const { stdout, stderr, code, interrupted, stalled, timedOut } = await runToEnd(
        claudeCommand(),
        args,
        // Marks these runs as Iris's own, so the Claude Code hook does not report them a second time.
        { ...(options?.env ?? process.env), IRIS_ORIGIN: "iris" },
        options?.signal,
        (line) => {
          for (const event of parser.line(line)) emitAgentEvent(event);
        },
        undefined,
        prompt,
        options?.cwd,
      );
      if (stalled) {
        throw new Error(
          `Claude Code printed nothing for ${Math.round(CLAUDE_IDLE_LIMIT_MS / 60_000)} minutes, so Iris stopped it.`,
        );
      }
      if (timedOut) {
        const tail = summarizeClaudeFailureTail(stdout, stderr);
        throw new Error(
          `Claude Code reached the ${Math.round(CLAUDE_RUN_LIMIT_MS / 60_000)}-minute run limit, so Iris stopped it${tail ? `: ${tail}` : "."}`,
        );
      }
      const messages = parseStreamOutput(stdout);
      const finished = messages.some((m) => m.type === "result");
      if (!finished && interrupted) {
        // Stopped on purpose for a steer. Keep the session id so the follow-up can resume it.
        yield* messages;
        yield { type: "result", stopReason: "interrupted" };
        return;
      }
      if (!finished) {
        const tail = summarizeClaudeFailureTail(stdout, stderr);
        throw new Error(
          `Claude Code exited ${code ?? "without a code"} before it finished${tail ? `: ${tail}` : ""}`,
        );
      }
      for (const m of markExitOneFailure(messages, code, interrupted)) yield m;
    },
  };
}
