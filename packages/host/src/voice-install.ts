import { execFile, execFileSync, spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  PYTHON_CANDIDATES,
  engineById,
  fileIsComplete,
  parsePythonVersion,
  pythonVersionOk,
  speechUrl,
  type VoiceEngine,
} from "./voice-engines.js";

export interface VoiceProgress {
  engineId: string;
  stage: "python" | "runtime" | "model" | "server";
  pct: number;
  phase: "working" | "ready" | "error";
  detail: string;
}

export interface VoiceStatus {
  engineId: string;
  installed: boolean;
  running: boolean;
  url: string;
}

const HEALTH_TIMEOUT_MS = 1500;
const START_WAIT_MS = 90_000;

/** Iris's own voice folder: a private virtual environment, the model files, and the server's log. */
export function voiceHome(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "voice");
}

function venvPython(home = voiceHome()): string {
  return process.platform === "win32"
    ? join(home, "venv", "Scripts", "python.exe")
    : join(home, "venv", "bin", "python");
}

function modelsDir(home = voiceHome()): string {
  return join(home, "models");
}

function serverScript(): string {
  return fileURLToPath(new URL("../voice/voice_server.py", import.meta.url));
}

let installing = false;

function runCapture(cmd: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { windowsHide: true, timeout: timeoutMs, encoding: "utf8" },
      (err, stdout, stderr) => {
        resolve(err ? "" : `${stdout}\n${stderr}`);
      },
    );
  });
}

/** Runs a command, streams each output line to onLine, and resolves with its exit code. */
function runStreamed(cmd: string, args: string[], onLine: (line: string) => void): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let carry = "";
    const feed = (buf: Buffer) => {
      carry += buf.toString("utf8");
      const parts = carry.split(/\r?\n|\r/);
      carry = parts.pop() ?? "";
      for (const line of parts) {
        const t = line.trim();
        if (t) onLine(t.slice(-160));
      }
    };
    child.stdout?.on("data", feed);
    child.stderr?.on("data", feed);
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/** A supported Python (3.10 to 3.13) from the launcher, PATH, or the folder winget installs to. Null when none. */
async function findPython(): Promise<string[] | null> {
  const candidates: string[][] = [...PYTHON_CANDIDATES];
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    candidates.unshift([
      join(process.env.LOCALAPPDATA, "Programs", "Python", "Python312", "python.exe"),
    ]);
  }
  for (const [cmd, ...rest] of candidates) {
    const out = await runCapture(cmd!, [...rest, "--version"], 8000);
    if (pythonVersionOk(parsePythonVersion(out))) return [cmd!, ...rest];
  }
  return null;
}

/** Health of a running voice server on a port. */
export async function voiceServerHealthy(port: number): Promise<boolean> {
  return fetch(`http://127.0.0.1:${port}/health`, {
    signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
  })
    .then((r) => r.ok)
    .catch(() => false);
}

function filesComplete(engine: VoiceEngine, home = voiceHome()): boolean {
  return engine.files.every((f) => {
    const p = join(modelsDir(home), f.name);
    return existsSync(p) && fileIsComplete(f, statSize(p));
  });
}

function statSize(path: string): number | null {
  try {
    return statSync(path).size;
  } catch {
    return null;
  }
}

/** Whether the engine's packages and model files are on disk. The server itself may or may not be running. */
export async function voiceEngineStatus(engineId: string): Promise<VoiceStatus | null> {
  const engine = engineById(engineId);
  if (!engine) return null;
  const installed = existsSync(venvPython()) && filesComplete(engine);
  const running = installed ? await voiceServerHealthy(engine.port) : false;
  return { engineId, installed, running, url: speechUrl(engine.port) };
}

/** Starts the engine's server in the background, unless it already answers. Resolves true once it does. */
export async function startVoiceServer(engineId: string): Promise<boolean> {
  const engine = engineById(engineId);
  if (!engine || !existsSync(venvPython()) || !filesComplete(engine)) return false;
  if (await voiceServerHealthy(engine.port)) return true;
  const home = voiceHome();
  mkdirSync(home, { recursive: true });
  const logPath = join(home, "server.log");
  const logFd = openSync(logPath, "a");
  const child = spawn(
    venvPython(),
    ["-I", serverScript(), "--models", modelsDir(), "--port", String(engine.port)],
    { detached: true, windowsHide: true, stdio: ["ignore", logFd, logFd] },
  );
  child.unref();
  if (child.pid) writeFileSync(join(home, "server.pid"), String(child.pid));
  const until = Date.now() + START_WAIT_MS;
  while (Date.now() < until) {
    if (await voiceServerHealthy(engine.port)) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

/**
 * The command that ends a server and everything it started. On Windows the venv's python.exe is a launcher that runs
 * the real interpreter as a child, so ending only the launcher leaves the server listening and a later start sees it
 * as healthy. /T ends the child too. Null on other systems, where a plain kill of the pid is used.
 */
export function stopTreeArgs(pid: number, platform = process.platform): string[] | null {
  return platform === "win32" ? ["/PID", String(pid), "/T", "/F"] : null;
}

/** Stops the server Iris started. A server started by hand is not known to Iris, so it is left alone. */
export function stopVoiceServer(): boolean {
  const pidPath = join(voiceHome(), "server.pid");
  if (!existsSync(pidPath)) return false;
  const pid = Number(readFileSync(pidPath, "utf8"));
  const treeArgs = pid > 0 ? stopTreeArgs(pid) : null;
  try {
    if (treeArgs) execFileSync("taskkill", treeArgs, { windowsHide: true, stdio: "ignore" });
    else if (pid > 0) process.kill(pid);
  } catch {
    /* already gone */
  }
  try {
    unlinkSync(pidPath);
  } catch {
    /* ignore */
  }
  return true;
}

/** Downloads one model file to a partial name, then renames it, so an interrupted download is never used. */
async function downloadFile(
  url: string,
  dest: string,
  onBytes: (loaded: number, total: number) => void,
): Promise<boolean> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok || !res.body) return false;
  const total = Number(res.headers.get("content-length") || 0);
  const part = `${dest}.part`;
  const out = createWriteStream(part);
  let loaded = 0;
  const reader = Readable.fromWeb(res.body as never);
  await new Promise<void>((resolve, reject) => {
    reader.on("data", (chunk: Buffer) => {
      loaded += chunk.length;
      onBytes(loaded, total);
    });
    reader.on("error", reject);
    out.on("finish", () => resolve());
    out.on("error", reject);
    reader.pipe(out);
  });
  renameSync(part, dest);
  return true;
}

/** A short test request. The reply must be WAV audio. */
async function testSpeech(port: number): Promise<boolean> {
  const res = await fetch(speechUrl(port), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: "Iris voice is ready.", voice: "af_heart" }),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  if (!res?.ok) return false;
  const head = Buffer.from(await res.arrayBuffer())
    .subarray(0, 4)
    .toString("ascii");
  return head === "RIFF";
}

/**
 * Installs an engine: a Python if none is supported (via winget on Windows), a private virtual environment, its
 * packages, its model files, then starts the server and checks it speaks. Each step reports progress.
 */
export async function installVoiceEngine(
  engineId: string,
  onProgress: (ev: VoiceProgress) => void,
): Promise<{ ok: boolean; message: string; url?: string }> {
  const engine = engineById(engineId);
  if (!engine) return { ok: false, message: "Unknown voice engine." };
  if (installing) return { ok: false, message: "A voice install is already running." };
  installing = true;
  const emit = (
    stage: VoiceProgress["stage"],
    pct: number,
    phase: VoiceProgress["phase"],
    detail: string,
  ) => onProgress({ engineId, stage, pct, phase, detail });
  const fail = (stage: VoiceProgress["stage"], message: string) => {
    emit(stage, 0, "error", message);
    return { ok: false, message };
  };
  try {
    const home = voiceHome();
    mkdirSync(home, { recursive: true });
    const hasVenv = existsSync(venvPython(home));
    let py = hasVenv ? null : await findPython();
    if (!hasVenv && !py) {
      if (process.platform !== "win32") {
        return fail("python", "Python 3.10 to 3.13 is needed. Install it, then try again.");
      }
      emit("python", 5, "working", "Installing Python 3.12 with winget…");
      await runStreamed(
        "winget",
        [
          "install",
          "-e",
          "--id",
          "Python.Python.3.12",
          "--silent",
          "--scope",
          "user",
          "--accept-package-agreements",
          "--accept-source-agreements",
        ],
        (line) => emit("python", 15, "working", line),
      );
      py = await findPython();
      if (!py)
        return fail(
          "python",
          "Could not install Python 3.12 automatically. Install it from python.org, then try again.",
        );
    }
    if (!hasVenv) {
      emit("python", 20, "working", "Creating Iris's voice environment…");
      const code = await runStreamed(
        py![0]!,
        [...py!.slice(1), "-m", "venv", join(home, "venv")],
        () => {},
      );
      if (code !== 0 || !existsSync(venvPython(home)))
        return fail("runtime", "Could not create the voice environment.");
    }
    emit("runtime", 30, "working", "Installing the voice packages…");
    let lines = 0;
    const code = await runStreamed(
      venvPython(home),
      ["-m", "pip", "install", "--disable-pip-version-check", ...engine.pipPackages],
      (line) => {
        lines += 1;
        emit("runtime", Math.min(55, 30 + lines), "working", line);
      },
    );
    if (code !== 0)
      return fail("runtime", "The voice packages did not install. See the log in ~/.iris/voice.");
    mkdirSync(modelsDir(home), { recursive: true });
    for (let i = 0; i < engine.files.length; i++) {
      const file = engine.files[i]!;
      const dest = join(modelsDir(home), file.name);
      if (fileIsComplete(file, statSize(dest))) continue;
      const base = 60 + Math.round((i / engine.files.length) * 30);
      emit("model", base, "working", `Downloading ${file.name}…`);
      const ok = await downloadFile(file.url, dest, (loaded, total) => {
        const share = total > 0 ? loaded / total : 0;
        const mb = Math.round(loaded / 1048576);
        emit(
          "model",
          base + Math.round(share * (30 / engine.files.length)),
          "working",
          `${file.name}: ${mb} MB${total ? ` of ${Math.round(total / 1048576)} MB` : ""}`,
        );
      });
      if (!ok)
        return fail(
          "model",
          `Could not download ${file.name}. Check the connection and try again.`,
        );
    }
    emit("server", 92, "working", "Starting the voice server…");
    if (!(await startVoiceServer(engineId)))
      return fail("server", "The voice server did not start. See ~/.iris/voice/server.log.");
    emit("server", 97, "working", "Checking the voice…");
    if (!(await testSpeech(engine.port)))
      return fail("server", "The voice server started but did not return audio.");
    const url = speechUrl(engine.port);
    emit("server", 100, "ready", `${engine.label} is ready.`);
    return { ok: true, message: `${engine.label} installed and ready.`, url };
  } catch (err) {
    return fail("runtime", err instanceof Error ? err.message : String(err));
  } finally {
    installing = false;
  }
}
