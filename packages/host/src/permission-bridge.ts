/**
 * Sends Claude Code's own permission prompts to the phone. The PermissionRequest hook (permission-hook.ts)
 * writes one request file; the host watches the folder, shows one request at a time on the phone, and writes
 * the answer back for the hook to return. Anything the phone does not answer falls back to Claude Code's
 * normal terminal prompt, so a missing host or phone never allows or denies on its own.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { PHONE_APPROVAL_TIMEOUT_MS } from "./approvals.js";

/** The host counts as running while its heartbeat is newer than this. */
export const HOST_ALIVE_MS = 10_000;

/** How long the hook waits for an answer: the phone's window plus a margin for the file round trip. */
export const HOOK_WAIT_MS = PHONE_APPROVAL_TIMEOUT_MS + 10_000;

const SUMMARY_CHARS = 300;
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

/** What the phone is asked. `ask` means: leave it to Claude Code's terminal prompt. */
export type PermissionDecision = "allow" | "deny" | "ask";

/** One request as written to disk by the hook. */
export interface PermissionRequest {
  id: string;
  tool: string;
  summary: string;
  session: string | null;
  folder: string;
  createdAt: number;
}

/** The PermissionRequest hook fields that Iris reads. */
export interface PermissionHookInput {
  hook_event_name?: unknown;
  session_id?: unknown;
  cwd?: unknown;
  tool_name?: unknown;
  tool_input?: unknown;
}

export function permissionDir(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "permissions");
}

function field(input: unknown, key: string): string {
  if (!input || typeof input !== "object") return "";
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : "";
}

/** One line for the phone: what the tool will do, in plain words. */
export function summarizeToolUse(tool: string, input: unknown): string {
  let line: string;
  if (tool === "Bash") line = `Run: ${field(input, "command")}`;
  else if (["Edit", "MultiEdit", "Write", "NotebookEdit"].includes(tool))
    line = `Edit ${field(input, "file_path") || field(input, "notebook_path")}`;
  else if (tool === "Read") line = `Read ${field(input, "file_path")}`;
  else if (tool === "WebFetch") line = `Fetch ${field(input, "url")}`;
  else if (tool === "WebSearch") line = `Search: ${field(input, "query")}`;
  else line = `Use ${tool}`;
  return line.length > SUMMARY_CHARS ? `${line.slice(0, SUMMARY_CHARS - 1)}…` : line;
}

function folderName(cwd: string): string {
  return cwd.split(/[\\/]/).filter(Boolean).pop() ?? "";
}

/** The request for a PermissionRequest event, or null when the event is not one Iris answers. */
export function permissionRequestFromHook(
  input: PermissionHookInput,
  id: string,
  now: number,
): PermissionRequest | null {
  if (input.hook_event_name !== "PermissionRequest") return null;
  if (typeof input.tool_name !== "string" || input.tool_name === "") return null;
  if (!SAFE_ID.test(id)) return null;
  const cwd = typeof input.cwd === "string" ? input.cwd : "";
  return {
    id,
    tool: input.tool_name,
    summary: summarizeToolUse(input.tool_name, input.tool_input),
    session: typeof input.session_id === "string" ? input.session_id : null,
    folder: folderName(cwd) || "Claude Code",
    createdAt: now,
  };
}

/**
 * Maps the phone's answer. A timeout asks the terminal. A refusal or a negation denies, so "Don't allow"
 * never allows. Allow, accept or yes allows. Anything else denies: an unknown answer never grants access.
 */
export function decisionFromAnswer(answer: string): PermissionDecision {
  if (answer === "timeout") return "ask";
  if (/\b(deny|reject|decline|don'?t|do not|not|no)\b/i.test(answer)) return "deny";
  return /allow|accept|yes/i.test(answer) ? "allow" : "deny";
}

/** The JSON Claude Code reads from a PermissionRequest hook; null prints nothing and keeps the terminal prompt. */
export function permissionHookOutput(decision: PermissionDecision): string | null {
  if (decision === "ask") return null;
  const behavior =
    decision === "allow"
      ? { behavior: "allow" }
      : { behavior: "deny", message: "Denied on your phone in Iris." };
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: "PermissionRequest", decision: behavior },
  });
}

function writeAtomic(file: string, body: unknown): void {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, JSON.stringify(body), "utf8");
  try {
    renameSync(tmp, file);
  } catch {
    // Windows refuses to replace a file another process has open. Write it in place instead.
    rmSync(tmp, { force: true });
    writeFileSync(file, JSON.stringify(body), "utf8");
  }
}

export function writeHostAlive(dir: string, now: number): void {
  mkdirSync(dir, { recursive: true });
  writeAtomic(join(dir, "host.alive.json"), { at: now });
}

function hostAlive(dir: string, now: number): boolean {
  try {
    const at = JSON.parse(readFileSync(join(dir, "host.alive.json"), "utf8")) as { at?: unknown };
    return typeof at.at === "number" && now - at.at <= HOST_ALIVE_MS;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface HookSideOptions {
  dir?: string;
  now?: () => number;
  waitMs?: number;
  pollMs?: number;
  id?: string;
}

/**
 * Hook side: hands the request to a running Iris host and waits for the phone's answer.
 * Returns "ask" at once when no host is running, and when no answer comes in time.
 */
export async function askIrisPermission(
  input: PermissionHookInput,
  opts: HookSideOptions = {},
): Promise<PermissionDecision> {
  const dir = opts.dir ?? permissionDir();
  const now = opts.now ?? Date.now;
  if (!hostAlive(dir, now())) return "ask";
  const id = opts.id ?? randomUUID();
  const req = permissionRequestFromHook(input, id, now());
  if (!req) return "ask";
  mkdirSync(dir, { recursive: true });
  const requestFile = join(dir, `${id}.request.json`);
  const decisionFile = join(dir, `${id}.decision.json`);
  writeAtomic(requestFile, req);
  const until = now() + (opts.waitMs ?? HOOK_WAIT_MS);
  try {
    while (now() < until) {
      if (existsSync(decisionFile)) {
        const out = JSON.parse(readFileSync(decisionFile, "utf8")) as { decision?: unknown };
        return out.decision === "allow" || out.decision === "deny" ? out.decision : "ask";
      }
      await sleep(opts.pollMs ?? 200);
    }
    return "ask";
  } catch {
    return "ask";
  } finally {
    rmSync(requestFile, { force: true });
    rmSync(decisionFile, { force: true });
  }
}

export interface WatchOptions {
  dir?: string;
  now?: () => number;
  /** How many phones are connected now. With none, the terminal prompt is used at once. */
  phoneCount: () => number;
  /** Shows one request on the phones and resolves with the answer label ("Allow", "Deny"). */
  show: (req: PermissionRequest) => Promise<string>;
  waitMs?: number;
  intervalMs?: number;
}

/**
 * Host side: picks up request files one at a time, asks the phone, and writes each decision back.
 * Returns a stop function.
 */
export function startPermissionWatch(opts: WatchOptions): { stop: () => void } {
  const dir = opts.dir ?? permissionDir();
  const now = opts.now ?? Date.now;
  const waitMs = opts.waitMs ?? PHONE_APPROVAL_TIMEOUT_MS;
  let busy = false;

  const answerOne = async (req: PermissionRequest): Promise<PermissionDecision> => {
    if (now() - req.createdAt > waitMs + 5_000) return "ask";
    if (opts.phoneCount() === 0) return "ask";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<string>((resolve) => {
      timer = setTimeout(() => resolve("timeout"), waitMs);
    });
    try {
      return decisionFromAnswer(await Promise.race([opts.show(req), timeout]));
    } catch {
      return "ask";
    } finally {
      clearTimeout(timer);
    }
  };

  const tick = async (): Promise<void> => {
    try {
      writeHostAlive(dir, now());
    } catch {
      // A failed heartbeat must not end the host. The next tick writes it again.
    }
    if (busy) return;
    let names: string[];
    try {
      names = readdirSync(dir).filter((n) => n.endsWith(".request.json"));
    } catch {
      return;
    }
    if (names.length === 0) return;
    busy = true;
    try {
      const reqs = names
        .map((n) => {
          try {
            return JSON.parse(readFileSync(join(dir, n), "utf8")) as PermissionRequest;
          } catch {
            return null;
          }
        })
        .filter((r): r is PermissionRequest => r !== null && SAFE_ID.test(r.id))
        .sort((a, b) => a.createdAt - b.createdAt);
      const req = reqs[0];
      if (req) {
        const decision = await answerOne(req);
        try {
          writeAtomic(join(dir, `${req.id}.decision.json`), { decision });
        } catch {
          // The hook times out and asks again. A failed write must not end the host.
        }
        try {
          // Removed even when the write failed, so the phone is not asked twice.
          rmSync(join(dir, `${req.id}.request.json`), { force: true });
        } catch {
          // Left in place if it cannot be removed. The host keeps running.
        }
      }
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void tick(), opts.intervalMs ?? 500);
  timer.unref();
  return {
    stop: () => {
      clearInterval(timer);
      try {
        rmSync(join(dir, "host.alive.json"), { force: true });
      } catch {
        // A blocked heartbeat path has nothing to clear. Stopping must still succeed.
      }
    },
  };
}
