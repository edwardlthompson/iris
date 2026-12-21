import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseLocateOutput, parseRegPath, type CliProbe } from "./cli-setup.js";

const QUICK_MS = 4_000;

/**
 * Resolves a Windows `.cmd`/`.bat` wrapper (e.g. `cursor-agent\agent.cmd`) directly to its
 * target `.ps1` script when it delegates straight to PowerShell, so `windowsHide: true` and
 * `-WindowStyle Hidden` apply to the PowerShell process itself (otherwise `cmd.exe` spawns a
 * visible grandchild `powershell.exe` console window that steals focus).
 */
export function resolveDirectPs1FromCmd(cmdPath: string): string | null {
  try {
    const text = readFileSync(cmdPath, "utf8");
    const m = /-File\s+"([^"]+\.ps1)"/i.exec(text);
    if (!m?.[1]) return null;
    const raw = m[1]
      .replace(/%SCRIPT_DIR%/gi, dirname(cmdPath))
      .replace(/%~dp0\\?/gi, `${dirname(cmdPath)}\\`);
    return existsSync(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function resolveDirectNodeFromCmd(cmdPath: string): { node: string; script: string } | null {
  try {
    const text = readFileSync(cmdPath, "utf8");
    const m = /"%_prog%"\s+"([^"]+\.(?:c?m?js))"\s+%\*/i.exec(text);
    if (!m?.[1]) return null;
    const base = dirname(cmdPath);
    const script = m[1].replace(/%dp0%\\?/gi, `${base}\\`).replace(/%~dp0\\?/gi, `${base}\\`);
    if (!existsSync(script)) return null;
    const bundledNode = join(base, "node.exe");
    return { node: existsSync(bundledNode) ? bundledNode : process.execPath, script };
  } catch {
    return null;
  }
}

/**
 * How to start a program on Windows. A .cmd or .bat shim runs through cmd.exe (unless it delegates
 * straight to a `.ps1` or an npm Node script, which run directly so no console window flashes), and
 * a .ps1 script runs through PowerShell hidden.
 */
export function invocation(
  file: string,
  args: readonly string[],
): { file: string; args: string[] } {
  const lower = file.toLowerCase();
  if (process.platform === "win32" && (lower.endsWith(".cmd") || lower.endsWith(".bat"))) {
    const directPs1 = resolveDirectPs1FromCmd(file);
    if (directPs1) {
      return {
        file: "powershell.exe",
        args: [
          "-NoProfile",
          "-NonInteractive",
          "-WindowStyle",
          "Hidden",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          directPs1,
          ...args,
        ],
      };
    }
    const directNode = resolveDirectNodeFromCmd(file);
    if (directNode) {
      return { file: directNode.node, args: [directNode.script, ...args] };
    }
    return { file: "cmd.exe", args: ["/d", "/c", file, ...args] };
  }
  if (process.platform === "win32" && lower.endsWith(".ps1")) {
    return {
      file: "powershell.exe",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        file,
        ...args,
      ],
    };
  }
  // Keep `join` referenced only if needed by future shims.
  void join;
  return { file, args: [...args] };
}

/**
 * Runs a program directly, never through a shell. A run that fails or stops early still returns
 * whatever it printed, and a run that hangs is stopped after QUICK_MS.
 */
function run(file: string, args: readonly string[], env: NodeJS.ProcessEnv): Promise<string> {
  const call = invocation(file, args);
  return new Promise((resolve) => {
    try {
      execFile(
        call.file,
        call.args,
        { env, timeout: QUICK_MS, windowsHide: true, maxBuffer: 256 * 1024 },
        (_error, stdout, stderr) => {
          resolve(`${String(stdout)}${String(stderr)}`);
        },
      );
    } catch {
      resolve("");
    }
  });
}

/** A copy of the environment with PATH replaced. Windows keeps one PATH variable, whatever its case. */
function withPath(env: NodeJS.ProcessEnv, value: string): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = {};
  for (const [key, val] of Object.entries(env)) {
    if (key.toUpperCase() !== "PATH") next[key] = val;
  }
  next.PATH = value;
  return next;
}

/** The real check: where.exe (or which) for each command, the person's PATH from the registry, and the program's own --version. */
export function productionProbe(): CliProbe {
  const platform = process.platform;
  const windows = platform === "win32";
  return {
    platform,
    processPath: process.env.PATH ?? process.env.Path ?? "",
    async userPath() {
      if (!windows) return "";
      const out = await run("reg.exe", ["query", "HKCU\\Environment", "/v", "Path"], process.env);
      return parseRegPath(out, process.env);
    },
    async locate(command, pathValue) {
      const env = withPath(process.env, pathValue);
      const out = windows
        ? await run("where.exe", [command], env)
        : await run("which", ["-a", command], env);
      return parseLocateOutput(out);
    },
    async version(file, args) {
      const out = await run(file, args, process.env);
      return (
        out
          .split(/\r?\n/)
          .map((line) => line.trim())
          .find((line) => line.length > 0) ?? ""
      );
    },
    exists: (file) => existsSync(file),
  };
}
