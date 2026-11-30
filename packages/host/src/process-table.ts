import { execFile } from "node:child_process";
import type { ProcessLine } from "./cli-run-registry.js";

/** The command line, and where known the start time, of each listed process. Pids that are gone are left out. */
export function listProcessLines(pids: number[]): Promise<ProcessLine[]> {
  const safe = pids.filter((pid) => Number.isInteger(pid) && pid > 0);
  if (safe.length === 0) return Promise.resolve([]);
  return process.platform === "win32" ? listWindows(safe) : listPosix(safe);
}

/** Reads Windows' process list. Only integer pids go into the filter, so nothing in it can be injected. */
function listWindows(pids: number[]): Promise<ProcessLine[]> {
  const filter = pids.map((pid) => `ProcessId=${pid}`).join(" OR ");
  const script =
    `Get-CimInstance Win32_Process -Filter '${filter}' | ` +
    "Select-Object ProcessId,CommandLine,@{n='CreatedAt';e={ if ($_.CreationDate) { " +
    "$_.CreationDate.ToUniversalTime().ToString('o') } else { $null } }} | ConvertTo-Json -Compress";
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { timeout: 20_000, windowsHide: true },
      (err, stdout) => resolve(err ? [] : parseWindowsRows(String(stdout))),
    );
  });
}

/** Reads PowerShell's JSON: one process as an object, several as a list. */
export function parseWindowsRows(stdout: string): ProcessLine[] {
  const text = stdout.trim();
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return rows.flatMap((row): ProcessLine[] => {
    const r = row as { ProcessId?: unknown; CommandLine?: unknown; CreatedAt?: unknown };
    if (typeof r.ProcessId !== "number") return [];
    const commandLine = typeof r.CommandLine === "string" ? r.CommandLine : "";
    // PowerShell writes 7 fractional digits; JavaScript reads milliseconds.
    const created =
      typeof r.CreatedAt === "string"
        ? Date.parse(r.CreatedAt.replace(/(\.\d{3})\d+/, "$1"))
        : Number.NaN;
    return [
      Number.isFinite(created)
        ? { pid: r.ProcessId, commandLine, createdAt: created }
        : { pid: r.ProcessId, commandLine },
    ];
  });
}

function listPosix(pids: number[]): Promise<ProcessLine[]> {
  return new Promise((resolve) => {
    execFile(
      "ps",
      ["-o", "pid=,args=", "-p", pids.join(",")],
      { timeout: 10_000 },
      (err, stdout) => {
        if (err) return resolve([]);
        const rows: ProcessLine[] = [];
        for (const line of String(stdout).split("\n")) {
          const m = /^\s*(\d+)\s+(.*)$/.exec(line);
          if (m) rows.push({ pid: Number(m[1]), commandLine: m[2] ?? "" });
        }
        resolve(rows);
      },
    );
  });
}
