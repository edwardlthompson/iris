import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

interface ShellEntry {
  id: string;
  command: string;
  proc: ChildProcess;
  output: string;
  exitCode: number | null;
  startedAt: number;
}

const sessions = new Map<string, ShellEntry>();
const MAX_BUF = 32_000;

function appendOut(entry: ShellEntry, chunk: Buffer): void {
  entry.output += chunk.toString("utf8");
  if (entry.output.length > MAX_BUF) {
    entry.output = `…[truncated]\n${entry.output.slice(-MAX_BUF)}`;
  }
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
  };
  proc.stdout?.on("data", (d: Buffer) => appendOut(entry, d));
  proc.stderr?.on("data", (d: Buffer) => appendOut(entry, d));
  proc.on("close", (code) => {
    entry.exitCode = code ?? 0;
  });
  sessions.set(id, entry);
  return { id, pid: proc.pid };
}

export function readShellSession(id: string): string {
  const s = sessions.get(id);
  if (!s) return `Shell session ${id} not found.`;
  const status = s.exitCode === null ? "running" : `exited (${s.exitCode})`;
  return `[${s.id} · ${status}]\n${s.output.slice(-8000) || "(no output yet)"}`;
}

export function sendShellInput(id: string, input: string): string {
  const s = sessions.get(id);
  if (!s || s.exitCode !== null) return `Shell session ${id} is not running.`;
  s.proc.stdin?.write(`${input}\n`);
  return `Sent input to ${id}.`;
}

export function killShellSession(id: string): string {
  const s = sessions.get(id);
  if (!s) return `Shell session ${id} not found.`;
  s.proc.kill();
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
