import { execFile, spawn } from "node:child_process";
import { resolveDirectNodeFromCmd, resolveDirectPs1FromCmd } from "./cli-setup-probe.js";

export type SafeCliResult = {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  error?: string;
};

export type SafeCliOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  maxChars?: number;
  platform?: NodeJS.Platform;
};

/**
 * Normalizes a CLI command for Node 20.12+/24+ on Windows, where spawning `.cmd`/`.bat` shims
 * or extensionless npm/pnpm global shims directly throws synchronous `Error: spawn EINVAL` / `ENOENT`.
 */
export function normalizeWindowsCli(
  file: string,
  args: readonly string[],
  platform: NodeJS.Platform = process.platform,
): { file: string; args: string[] } {
  if (platform !== "win32") return { file, args: [...args] };
  const trimmed = file.trim();
  const lower = trimmed.toLowerCase();
  if (lower.endsWith(".ps1")) {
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
        trimmed,
        ...args,
      ],
    };
  }
  if (lower.endsWith(".cmd") || lower.endsWith(".bat")) {
    const directPs1 = resolveDirectPs1FromCmd(trimmed);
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
    const directNode = resolveDirectNodeFromCmd(trimmed);
    if (directNode) {
      return { file: directNode.node, args: [directNode.script, ...args] };
    }
  }
  if (lower.endsWith(".exe") || lower.endsWith(".com")) {
    return { file: trimmed, args: [...args] };
  }
  // Any .cmd/.bat shim or bare command name (e.g. "codex", "agy") runs via cmd.exe without shell-evaluating user prose.
  return { file: "cmd.exe", args: ["/d", "/c", trimmed, ...args] };
}

function killProcessTree(pid: number | undefined, fallbackKill: () => void): void {
  if (process.platform === "win32" && pid) {
    try {
      execFile("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, () => {});
      return;
    } catch {
      /* fall through */
    }
  }
  try {
    fallbackKill();
  } catch {
    /* ignore */
  }
}

/**
 * Spawns a CLI tool with synchronous `try/catch` protection, bounded output, and hard timeout
 * settlement (never hangs even if a Windows grandchild holds stdout/stderr pipes open).
 */
export function execCliSafe(
  file: string,
  args: readonly string[],
  opts: SafeCliOptions = {},
): Promise<SafeCliResult> {
  const timeoutMs = Math.max(100, opts.timeoutMs ?? 3_000);
  const maxChars = Math.max(1_024, opts.maxChars ?? 512_000);
  const call = normalizeWindowsCli(file, args, opts.platform);

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (res: SafeCliResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    let child: ReturnType<typeof spawn>;
    const timer = setTimeout(() => {
      killProcessTree(child?.pid, () => child?.kill("SIGKILL"));
      finish({
        code: null,
        stdout,
        stderr,
        timedOut: true,
        error: `timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);

    try {
      child = spawn(call.file, call.args, {
        ...(opts.cwd ? { cwd: opts.cwd } : {}),
        env: opts.env ?? process.env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      finish({ code: null, stdout: "", stderr: "", timedOut: false, error: msg });
      return;
    }

    child.stdout?.on("data", (chunk: Buffer | string) => {
      if (stdout.length < maxChars) stdout = (stdout + String(chunk)).slice(0, maxChars);
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      if (stderr.length < maxChars) stderr = (stderr + String(chunk)).slice(0, maxChars);
    });
    child.on("error", (err) => {
      finish({ code: null, stdout, stderr, timedOut: false, error: err.message });
    });
    child.on("close", (code) => {
      finish({ code, stdout, stderr, timedOut: false });
    });
  });
}

/**
 * Isolates a status/usage probe so neither a synchronous throw, an unhandled rejection,
 * nor an infinite hang can ever stall or crash `snapshotLegs()`.
 */
export async function safeProbe<T>(
  label: string,
  fn: () => Promise<T> | T,
  timeoutMs: number,
  fallback: T,
  onWarn: (msg: string) => void = (m) => console.warn(m),
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = Promise.resolve().then(fn);
    // Attach a no-op catch so a late rejection after timeout never triggers unhandledRejection.
    void work.catch(() => undefined);
    const timeout = new Promise<{ __timedOut: true }>((resolve) => {
      timer = setTimeout(() => resolve({ __timedOut: true }), Math.max(50, timeoutMs));
      timer.unref?.();
    });
    const winner = await Promise.race([
      work.then((value) => ({ __timedOut: false as const, value })),
      timeout,
    ]);
    if (winner.__timedOut) {
      onWarn(`[iris:probe] ${label} timed out after ${timeoutMs}ms; using fallback`);
      return fallback;
    }
    return winner.value;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onWarn(`[iris:probe] ${label} failed (${msg}); using fallback`);
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
