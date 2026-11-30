import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { parseLocateOutput, parseRegPath, type CliProbe } from "./cli-setup.js";

const QUICK_MS = 4_000;

/**
 * How to start a program on Windows. A .cmd or .bat shim has to run through cmd.exe, and a .ps1 script
 * through PowerShell. Node refuses to start those files directly, so they always go through these.
 */
export function invocation(
  file: string,
  args: readonly string[],
): { file: string; args: string[] } {
  const lower = file.toLowerCase();
  if (process.platform === "win32" && (lower.endsWith(".cmd") || lower.endsWith(".bat"))) {
    return { file: "cmd.exe", args: ["/d", "/c", file, ...args] };
  }
  if (process.platform === "win32" && lower.endsWith(".ps1")) {
    return {
      file: "powershell.exe",
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...args],
    };
  }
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
