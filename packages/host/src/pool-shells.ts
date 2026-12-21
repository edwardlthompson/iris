import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

/** What a monitor sends: a new output line that holds its text, or the session's end when it had a monitor (A-029). */
export type ShellMonitorEvent =
  | { kind: "match"; sessionId: string; watchId: string; text: string; line: string }
  | { kind: "exit"; sessionId: string; exitCode: number };

interface ShellWatch {
  id: string;
  text: string;
  /** The output after the last newline, held until its line is complete. */
  partial: string;
  hits: number;
}

interface ShellEntry {
  id: string;
  command: string;
  proc: ChildProcess;
  output: string;
  exitCode: number | null;
  startedAt: number;
  watches: ShellWatch[];
}

const sessions = new Map<string, ShellEntry>();
const MAX_BUF = 32_000;
const MAX_WATCHES_PER_SESSION = 5;
const MAX_HITS_PER_WATCH = 20;
const MAX_WATCH_TEXT = 120;
const MAX_PARTIAL_LINE = 4_000;

let monitorSink: ((event: ShellMonitorEvent) => void) | null = null;

/** Where monitor events go. The host sends them to the phone. Unset, they are dropped. */
export function setShellMonitorSink(sink: ((event: ShellMonitorEvent) => void) | null): void {
  monitorSink = sink;
}

function emitMonitor(event: ShellMonitorEvent): void {
  try {
    monitorSink?.(event);
  } catch {
    /* a sink that fails must not stop the session */
  }
}

function appendOut(entry: ShellEntry, chunk: Buffer): void {
  const text = chunk.toString("utf8");
  entry.output += text;
  if (entry.output.length > MAX_BUF) {
    entry.output = `…[truncated]\n${entry.output.slice(-MAX_BUF)}`;
  }
  for (const watch of entry.watches) scanForWatch(entry, watch, text);
}

/** Matches each line once it is complete, so a line split across two chunks counts as one line. Text is matched without case. */
function scanForWatch(entry: ShellEntry, watch: ShellWatch, text: string): void {
  const parts = `${watch.partial}${text}`.split("\n");
  watch.partial = (parts.pop() ?? "").slice(-MAX_PARTIAL_LINE);
  const needle = watch.text.toLowerCase();
  for (const raw of parts) {
    const line = raw.replace(/\r$/, "");
    if (!line.toLowerCase().includes(needle)) continue;
    if (watch.hits >= MAX_HITS_PER_WATCH) return;
    watch.hits += 1;
    emitMonitor({
      kind: "match",
      sessionId: entry.id,
      watchId: watch.id,
      text: watch.text,
      line: line.slice(0, 300),
    });
  }
}

/**
 * Starts a monitor on a running session. Each new output line that holds `text`, without regard to case, becomes a
 * notice. At most five monitors a session and twenty notices a monitor, so a chatty script cannot flood the phone.
 */
export function watchShellSession(
  id: string,
  text: string,
): { ok: boolean; watchId?: string; reason?: string } {
  const s = sessions.get(id);
  if (!s) return { ok: false, reason: missingSessionMessage(id) };
  const needle = String(text ?? "").trim();
  if (!needle) return { ok: false, reason: "Enter the text to watch for." };
  if (needle.length > MAX_WATCH_TEXT) {
    return { ok: false, reason: `Keep the text under ${MAX_WATCH_TEXT} characters.` };
  }
  if (s.exitCode !== null) {
    return {
      ok: false,
      reason: `Shell session ${id} has already exited (${s.exitCode}), so there is nothing to watch.`,
    };
  }
  if (s.watches.length >= MAX_WATCHES_PER_SESSION) {
    return { ok: false, reason: `A session takes at most ${MAX_WATCHES_PER_SESSION} watches.` };
  }
  const watchId = randomUUID().slice(0, 8);
  s.watches.push({ id: watchId, text: needle, partial: "", hits: 0 });
  return { ok: true, watchId };
}

export function startShellSession(
  command: string,
  cwd: string,
): { id: string; pid: number | undefined } {
  const id = randomUUID().slice(0, 8);
  const shell = process.platform === "win32" ? "powershell.exe" : "sh";
  const args = process.platform === "win32" ? ["-NoProfile", "-Command", command] : ["-c", command];
  const proc = spawn(shell, args, {
    cwd: resolve(cwd),
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const entry: ShellEntry = {
    id,
    command,
    proc,
    output: "",
    exitCode: null,
    startedAt: Date.now(),
    watches: [],
  };
  proc.stdout?.on("data", (d: Buffer) => appendOut(entry, d));
  proc.stderr?.on("data", (d: Buffer) => appendOut(entry, d));
  // A shell that cannot start (a missing folder or program) reports an error event. Without a listener Node throws it
  // from the event loop. Record it as the session's output and mark the session ended, so a read says what went wrong.
  proc.on("error", (err) => {
    appendOut(entry, Buffer.from(`[could not start] ${err.message}\n`, "utf8"));
    if (entry.exitCode === null) {
      entry.exitCode = 1;
      if (entry.watches.length > 0) emitMonitor({ kind: "exit", sessionId: entry.id, exitCode: 1 });
    }
  });
  proc.on("close", (code) => {
    entry.exitCode = code ?? 0;
    if (entry.watches.length > 0) {
      emitMonitor({ kind: "exit", sessionId: entry.id, exitCode: entry.exitCode });
    }
  });
  sessions.set(id, entry);
  return { id, pid: proc.pid };
}

/** Models spell the session key several ways. The first non-empty one wins, and `sessionId` (the schema's name) comes first. */
const SESSION_ID_KEYS = [
  "sessionId",
  "session_id",
  "sessionID",
  "shellSessionId",
  "shell_id",
  "shellId",
  "session",
  "id",
] as const;

/** The session id a shell_session call names, or "" when it names none. */
export function shellSessionIdFromArgs(args: Record<string, unknown>): string {
  for (const key of SESSION_ID_KEYS) {
    const v = args[key];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
}

/** Says what is wrong with the id and which sessions exist, so the next call can name one. */
function missingSessionMessage(id: string): string {
  const head = id
    ? `Shell session ${id} not found.`
    : 'No sessionId given. Pass the id that action "start" returned.';
  const tail = sessions.size
    ? `Active sessions:\n${listShellSessions()}`
    : 'There are no active shell sessions; start one with action "start".';
  return `${head} ${tail}`;
}

export function readShellSession(id: string): string {
  const s = sessions.get(id);
  if (!s) return missingSessionMessage(id);
  const status = s.exitCode === null ? "running" : `exited (${s.exitCode})`;
  return `[${s.id} · ${status}]\n${s.output.slice(-8000) || "(no output yet)"}`;
}

export function sendShellInput(id: string, input: string): string {
  const s = sessions.get(id);
  if (!s) return missingSessionMessage(id);
  if (s.exitCode !== null)
    return `Shell session ${id} is not running (it exited with ${s.exitCode}).`;
  s.proc.stdin?.write(`${input}\n`);
  return `Sent input to ${id}.`;
}

export function killShellSession(id: string): string {
  const s = sessions.get(id);
  if (!s) return missingSessionMessage(id);
  // A session the owner or the agent stopped sends no end notice: the monitors are dropped before the process closes.
  s.watches.length = 0;
  if (process.platform === "win32" && s.proc.pid) {
    try {
      spawn("taskkill", ["/PID", String(s.proc.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      }).unref();
    } catch {
      /* fall through to proc.kill */
    }
  }
  try {
    s.proc.kill();
  } catch {
    /* ignore */
  }
  sessions.delete(id);
  return `Killed shell session ${id}.`;
}

/** One row per shell session, for the phone's Tasks sheet (tasks_list_result). listShellSessions is the agent's text view. */
export type ShellSessionRow = {
  id: string;
  command: string;
  running: boolean;
  exitCode: number | null;
};

export function listShellSessionRows(): ShellSessionRow[] {
  return [...sessions.values()].map((s) => ({
    id: s.id,
    command: s.command.slice(0, 80),
    running: s.exitCode === null,
    exitCode: s.exitCode,
  }));
}

export function listShellSessions(): string {
  if (!sessions.size) return "(no active shell sessions)";
  return [...sessions.values()]
    .map(
      (s) =>
        `${s.id} (${s.exitCode === null ? "running" : `exit ${s.exitCode}`}): ${s.command.slice(0, 80)}`,
    )
    .join("\n");
}
