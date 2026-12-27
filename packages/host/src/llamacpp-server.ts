import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, closeSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export const DEFAULT_LLAMACPP_PORT = 8080;
export const DEFAULT_HEALTH_TIMEOUT_MS = 90_000;
export const LLAMACPP_INSTALL_HINT =
  "Install llama.cpp (winget install ggml.llamacpp or place llama-server.exe in %LOCALAPPDATA%\\llama.cpp\\) and retry.";

export type LlamacppServerState =
  "ready" | "loading" | "stopped" | "no_binary" | "low_vram" | "failed";

export type LlamacppStartResult =
  | {
      ok: true;
      state: "ready";
      port: number;
      pid: number | null;
      binary: string;
      logPath: string;
      healthUrl: string;
      reused: boolean;
    }
  | {
      ok: false;
      state: "no_binary" | "low_vram" | "failed";
      port: number;
      reason: string;
      hint?: string;
      logPath?: string;
      logTail?: string[];
      action?: string;
    };

export type LocateOptions = {
  prefPath?: string | undefined;
  pathEnv?: string | undefined;
  localAppData?: string | undefined;
  platform?: NodeJS.Platform;
  exists?: (file: string) => boolean;
};

/** Resolves llama-server binary: pref -> PATH -> %LOCALAPPDATA%\llama.cpp\llama-server.exe -> /usr/local/bin/llama-server. */
export function locateLlamaServerBinary(opts: LocateOptions = {}): string | null {
  const exists = opts.exists ?? existsSync;
  const platform = opts.platform ?? process.platform;
  const candidates: string[] = [];
  if (opts.prefPath?.trim()) candidates.push(opts.prefPath.trim());
  const pathEnv = opts.pathEnv ?? process.env.PATH ?? "";
  const names = platform === "win32" ? ["llama-server.exe", "llama-server"] : ["llama-server"];
  for (const dir of pathEnv.split(delimiter).filter(Boolean)) {
    for (const name of names) candidates.push(join(dir, name));
  }
  const localAppData = opts.localAppData ?? process.env.LOCALAPPDATA;
  if (localAppData) {
    candidates.push(join(localAppData, "llama.cpp", "llama-server.exe"));
    const wingetRoot = join(localAppData, "Microsoft", "WinGet", "Packages");
    if (exists(wingetRoot)) {
      try {
        for (const entry of readdirSync(wingetRoot)) {
          if (entry.toLowerCase().startsWith("ggml.llamacpp")) {
            candidates.push(join(wingetRoot, entry, "llama-server.exe"));
          }
        }
      } catch {
        /* ignore unreadable WinGet package dir */
      }
    }
  }
  candidates.push("/usr/local/bin/llama-server");
  return candidates.find((p) => exists(p)) ?? null;
}

export function defaultLlamacppLogPath(port: number, irisHome?: string): string {
  const base = irisHome ?? process.env.IRIS_HOME ?? join(homedir(), ".iris");
  return join(base, "logs", `llamacpp-${port}.log`);
}

function readLogTail(logPath: string, maxLines = 40): string[] {
  try {
    const lines = readFileSync(logPath, "utf8").split(/\r?\n/);
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    return lines.slice(-maxLines);
  } catch {
    return [];
  }
}

export type VramCheckResult =
  | { ok: true; freeGb: number | null }
  | { ok: false; reason: string; action?: string; freeGb: number | null };

export type ServerSupervisorDeps = {
  exists?: (file: string) => boolean;
  spawnFn?: (binary: string, args: string[], logPath: string) => { pid: number | null };
  fetchFn?: typeof fetch;
  killTree?: (pid: number) => Promise<void> | void;
  vramGuard?: () => Promise<VramCheckResult>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  irisHome?: string;
  platform?: NodeJS.Platform;
};

type RunningInstance = {
  port: number;
  pid: number | null;
  binary: string;
  logPath: string;
  healthUrl: string;
  modelName?: string | undefined;
};

function defaultSpawn(binary: string, args: string[], logPath: string): { pid: number | null } {
  mkdirSync(join(logPath, ".."), { recursive: true });
  const fd = openSync(logPath, "a");
  try {
    const child = spawn(binary, args, {
      detached: true,
      windowsHide: true,
      stdio: ["ignore", fd, fd],
    });
    child.unref();
    return { pid: child.pid ?? null };
  } finally {
    closeSync(fd);
  }
}

function defaultKillTree(pid: number, platform: NodeJS.Platform): Promise<void> {
  return new Promise((resolve) => {
    if (platform === "win32") {
      const killer = spawn("taskkill", ["/T", "/F", "/PID", String(pid)], {
        windowsHide: true,
        stdio: "ignore",
      });
      killer.on("close", () => resolve());
      killer.on("error", () => resolve());
      return;
    }
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* already stopped */
      }
    }
    resolve();
  });
}

async function probeHealth(
  fetchFn: typeof fetch,
  port: number,
  expectedModel?: string,
): Promise<"ok" | "model_mismatch" | "down"> {
  try {
    const res = await fetchFn(`http://127.0.0.1:${port}/health`);
    if (res.status !== 200) return "down";
    if (!expectedModel) return "ok";
    const mRes = await fetchFn(`http://127.0.0.1:${port}/v1/models`).catch(() => null);
    if (!mRes || !mRes.ok) return "ok";
    const body = (await mRes.json().catch(() => null)) as {
      data?: Array<{ id?: string }>;
    } | null;
    const ids = (body?.data ?? []).map((d) => String(d.id ?? "").toLowerCase());
    if (!ids.length) return "ok";
    const needle = expectedModel.toLowerCase();
    return ids.some((id) => id.includes(needle) || needle.includes(id)) ? "ok" : "model_mismatch";
  } catch {
    return "down";
  }
}

/** Single-instance-per-port supervisor for local llama-server (S92-02 / brief S91-02). */
export function createLlamacppSupervisor(deps: ServerSupervisorDeps = {}) {
  const instances = new Map<number, RunningInstance>();
  const fetchFn = deps.fetchFn ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const platform = deps.platform ?? process.platform;
  const spawnFn = deps.spawnFn ?? defaultSpawn;
  const killTree = deps.killTree ?? ((pid: number) => defaultKillTree(pid, platform));

  return {
    getInstance(port = DEFAULT_LLAMACPP_PORT): RunningInstance | null {
      return instances.get(port) ?? null;
    },

    async start(opts: {
      port?: number;
      args?: string[];
      prefBinaryPath?: string;
      pathEnv?: string;
      localAppData?: string;
      modelName?: string;
      timeoutMs?: number;
      pollMs?: number;
    }): Promise<LlamacppStartResult> {
      const port = opts.port ?? DEFAULT_LLAMACPP_PORT;
      const healthUrl = `http://127.0.0.1:${port}/health`;
      const existing = instances.get(port);
      if (existing) {
        const health = await probeHealth(fetchFn, port, opts.modelName ?? existing.modelName);
        if (health === "ok") {
          return {
            ok: true,
            state: "ready",
            port,
            pid: existing.pid,
            binary: existing.binary,
            logPath: existing.logPath,
            healthUrl,
            reused: true,
          };
        }
        if (health === "model_mismatch") {
          return {
            ok: false,
            state: "failed",
            port,
            reason: `Port ${port} is serving a different model; pick another port or stop the existing server.`,
            logPath: existing.logPath,
          };
        }
        instances.delete(port);
      }

      const binary = locateLlamaServerBinary({
        prefPath: opts.prefBinaryPath,
        pathEnv: opts.pathEnv,
        localAppData: opts.localAppData,
        platform,
        ...(deps.exists ? { exists: deps.exists } : {}),
      });
      if (!binary) {
        return {
          ok: false,
          state: "no_binary",
          port,
          reason: "llama-server binary not found",
          hint: LLAMACPP_INSTALL_HINT,
        };
      }

      if (deps.vramGuard) {
        const guard = await deps.vramGuard();
        if (!guard.ok) {
          return {
            ok: false,
            state: "low_vram",
            port,
            reason: guard.reason,
            ...(guard.action ? { action: guard.action } : {}),
          };
        }
      }

      const logPath = defaultLlamacppLogPath(port, deps.irisHome);
      const { pid } = spawnFn(binary, opts.args ?? [], logPath);
      const deadline = now() + (opts.timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS);
      const pollMs = opts.pollMs ?? 250;
      while (now() <= deadline) {
        const status = await probeHealth(fetchFn, port, opts.modelName);
        if (status === "ok") {
          instances.set(port, { port, pid, binary, logPath, healthUrl, modelName: opts.modelName });
          return { ok: true, state: "ready", port, pid, binary, logPath, healthUrl, reused: false };
        }
        if (status === "model_mismatch") {
          if (pid !== null) await killTree(pid);
          return {
            ok: false,
            state: "failed",
            port,
            reason: `Another llama-server on port ${port} answered with a different model.`,
            logPath,
            logTail: readLogTail(logPath, 40),
          };
        }
        if (now() + pollMs > deadline) break;
        await sleep(pollMs);
      }
      if (pid !== null) await killTree(pid);
      return {
        ok: false,
        state: "failed",
        port,
        reason: `llama-server did not become healthy on port ${port} within ${Math.round((opts.timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS) / 1000)}s.`,
        logPath,
        logTail: readLogTail(logPath, 40),
      };
    },

    async stop(port = DEFAULT_LLAMACPP_PORT): Promise<boolean> {
      const running = instances.get(port);
      if (!running) return false;
      instances.delete(port);
      if (running.pid !== null) await killTree(running.pid);
      return true;
    },
  };
}
