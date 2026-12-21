import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { buildDockerSandboxInvocation } from "./os-sandbox.js";

const execFileAsync = promisify(execFile);

export interface CodeRunResult {
  ok: boolean;
  language: "python" | "node";
  stdout: string;
  stderr: string;
  artifacts: Array<{ name: string; mimeType: string; bytes: number; path: string }>;
  timedOut?: boolean;
  error?: string;
}

function sessionDir(sessionId: string): string {
  const safe = String(sessionId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "sandbox-sessions", safe);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function safeChildEnv(outDir: string): NodeJS.ProcessEnv {
  // Strip host secrets/API keys before running user or model-authored interpreter snippets.
  return {
    PATH: process.env.PATH || "",
    SYSTEMROOT: process.env.SYSTEMROOT || "",
    TEMP: outDir,
    TMP: outDir,
    HOME: outDir,
    MPLBACKEND: "Agg",
    IRIS_PLOT_DIR: outDir,
    PYTHONIOENCODING: "utf-8",
  };
}

function mimeFor(ext: string): string {
  if (ext === ".png") return "image/png";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".csv") return "text/csv";
  if (ext === ".json") return "application/json";
  return "application/octet-stream";
}

/** Run Python or Node code in an isolated session directory with secret-stripped env and artifact capture (B-017). */
export async function runCodeInterpreter(input: {
  sessionId?: string;
  language: "python" | "node";
  code: string;
  timeoutMs?: number;
  useContainer?: boolean;
}): Promise<CodeRunResult> {
  const dir = sessionDir(input.sessionId || "default");
  const outDir = join(dir, "artifacts");
  mkdirSync(outDir, { recursive: true });
  const before = new Map<string, number>();
  for (const name of readdirSync(outDir)) {
    try {
      before.set(name, statSync(join(outDir, name)).mtimeMs);
    } catch {
      /* ignore */
    }
  }
  const timeoutMs = Math.max(1000, Math.min(30_000, input.timeoutMs ?? 15_000));
  const scriptFile = join(dir, input.language === "python" ? "snippet.py" : "snippet.mjs");
  writeFileSync(scriptFile, String(input.code || ""), "utf8");
  const env = safeChildEnv(outDir);

  if (input.useContainer) {
    const dockerInv = buildDockerSandboxInvocation(
      input.language === "python" ? "python /workspace/snippet.py" : "node /workspace/snippet.mjs",
      dir,
      input.language === "python" ? "python:3.12-slim" : "node:22-slim",
    );
    try {
      const { stdout, stderr } = await execFileAsync(dockerInv.bin, dockerInv.args, {
        timeout: timeoutMs,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      });
      return {
        ok: true,
        language: input.language,
        stdout: String(stdout || "").slice(0, 12_000),
        stderr: String(stderr || "").slice(0, 4_000),
        artifacts: [],
      };
    } catch {
      /* fall back to secret-stripped local session sandbox */
    }
  }

  const candidates =
    input.language === "python"
      ? process.platform === "win32"
        ? ["python", "python3"]
        : ["python3", "python"]
      : [process.execPath];

  let lastErr: unknown = null;
  for (const exe of candidates) {
    try {
      const { stdout, stderr } = await execFileAsync(exe, [scriptFile], {
        cwd: dir,
        env,
        timeout: timeoutMs,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      });
      const artifacts: CodeRunResult["artifacts"] = [];
      for (const name of readdirSync(outDir)) {
        const ext = extname(name).toLowerCase();
        if (![".png", ".svg", ".csv", ".json"].includes(ext)) continue;
        const fp = join(outDir, name);
        if (!existsSync(fp)) continue;
        const st = statSync(fp);
        if (st.mtimeMs === before.get(name)) continue;
        artifacts.push({ name, mimeType: mimeFor(ext), bytes: st.size, path: fp });
      }
      return {
        ok: true,
        language: input.language,
        stdout: String(stdout || "").slice(0, 12_000),
        stderr: String(stderr || "").slice(0, 4_000),
        artifacts,
      };
    } catch (err: unknown) {
      lastErr = err;
      const e = err as { code?: string; killed?: boolean; stdout?: string; stderr?: string };
      if (e.code === "ENOENT") continue;
      return {
        ok: false,
        language: input.language,
        stdout: String(e.stdout || "").slice(0, 12_000),
        stderr: String(e.stderr || "").slice(0, 4_000),
        artifacts: [],
        ...(e.killed ? { timedOut: true } : {}),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return {
    ok: false,
    language: input.language,
    stdout: "",
    stderr: "",
    artifacts: [],
    error: `Runtime unavailable: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`,
  };
}

/** Read a captured code-interpreter artifact safely from the session directory (never traverses outside). */
export function readCodeArtifact(sessionId: string, name: string): Buffer | null {
  const safeName = String(name || "").replace(/[\\/]/g, "");
  if (!safeName || safeName === "." || safeName === "..") return null;
  const fp = join(sessionDir(sessionId), "artifacts", safeName);
  return existsSync(fp) ? readFileSync(fp) : null;
}
