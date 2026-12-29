/**
 * Warm local streaming STT daemon manager (STT-01, OD-4 Option B: Dual-path RealtimeSTT pattern).
 * Preview: `k2-fsa/sherpa-onnx` (Apache-2.0) CPU streaming Zipformer/Moonshine (0 GB VRAM default).
 * Final pass: Parakeet TDT / Whisper accurate decode (reuses `~/.iris/whisper/parakeet.dll` or `whisper.dll`).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type SttState = "stopped" | "loading" | "ready" | "missing" | "failed";

export type SttConfig = {
  port: number;
  host: string;
  useGpu: boolean;
  previewModel: string;
  finalModel: string;
  sttDir: string;
  whisperDir: string;
};

export type SttStatus = {
  state: SttState;
  wsUrl: string;
  healthUrl: string;
  previewEngine: string;
  finalEngine: string;
  useGpu: boolean;
  reason: string | null;
  binaryPath: string | null;
  pid: number | null;
};

export function defaultSttConfig(env = process.env): SttConfig {
  const home = env.IRIS_HOME || join(homedir(), ".iris");
  const sttDir = join(home, "stt");
  const preferred = [
    env.IRIS_STT_PREVIEW_MODEL,
    "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11",
    "sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06",
  ].filter(Boolean) as string[];
  const previewModel =
    preferred.find((m) => existsSync(join(sttDir, m, "tokens.txt"))) ||
    "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11";
  return {
    port: Number(env.IRIS_STT_PORT) || 8082,
    host: "127.0.0.1",
    useGpu: env.IRIS_STT_GPU === "1",
    previewModel,
    finalModel: env.IRIS_STT_FINAL_MODEL || "parakeet-tdt-0.6b-v3",
    sttDir,
    whisperDir: join(home, "whisper"),
  };
}

export function locateSttBinary(
  cfg: SttConfig,
  exists: (p: string) => boolean = existsSync,
): string | null {
  const names = [
    "sherpa-onnx-online-websocket-server.exe",
    "sherpa-onnx-online-websocket-server",
    "iris-stt-server.exe",
    "iris-stt-server",
  ];
  for (const name of names) {
    const direct = join(cfg.sttDir, name);
    if (exists(direct)) return direct;
  }
  // Auto-discover extracted release folders (e.g. ~/.iris/stt/sherpa-onnx-v2.0.4-win-x64-*/bin/).
  try {
    for (const entry of readdirSync(cfg.sttDir)) {
      if (!entry.startsWith("sherpa-onnx-")) continue;
      for (const name of names) {
        const nested = join(cfg.sttDir, entry, "bin", name);
        if (exists(nested)) return nested;
      }
    }
  } catch {
    /* sttDir missing or mocked */
  }
  return null;
}

export function detectFinalBackend(
  cfg: SttConfig,
  exists: (p: string) => boolean = existsSync,
): string {
  if (
    exists(join(cfg.whisperDir, "parakeet.dll")) ||
    exists(join(cfg.sttDir, "parakeet-tdt-0.6b-v3.onnx"))
  ) {
    return "parakeet";
  }
  if (
    exists(join(cfg.whisperDir, "whisper-cli.exe")) ||
    exists(join(cfg.whisperDir, "whisper.dll"))
  ) {
    return "whisper.cpp";
  }
  return "none";
}

function pickModelFile(modelDir: string, base: string, exists: (p: string) => boolean): string {
  const int8 = join(modelDir, `${base}.int8.onnx`);
  if (exists(int8)) return int8;
  return join(modelDir, `${base}.onnx`);
}

export function buildSherpaArgs(
  cfg: SttConfig,
  exists: (p: string) => boolean = existsSync,
): string[] {
  const modelDir = join(cfg.sttDir, cfg.previewModel);
  return [
    `--port=${cfg.port}`,
    `--num-work-threads=4`,
    `--loop-interval-ms=10`,
    `--end-tail-padding=0.2`,
    `--tokens=${join(modelDir, "tokens.txt")}`,
    `--encoder=${pickModelFile(modelDir, "encoder", exists)}`,
    `--decoder=${pickModelFile(modelDir, "decoder", exists)}`,
    `--joiner=${pickModelFile(modelDir, "joiner", exists)}`,
    `--provider=${cfg.useGpu ? "cuda" : "cpu"}`,
  ];
}

export class SttDaemonManager {
  private child: ChildProcess | null = null;
  private state: SttState = "stopped";
  private reason: string | null = null;
  private binaryPath: string | null = null;

  constructor(
    private readonly cfg: SttConfig = defaultSttConfig(),
    private readonly deps: {
      exists?: (p: string) => boolean;
      spawnFn?: typeof spawn;
      fetchFn?: typeof fetch;
    } = {},
  ) {}

  get wsUrl(): string {
    return `ws://${this.cfg.host}:${this.cfg.port}`;
  }

  get healthUrl(): string {
    return `http://${this.cfg.host}:${this.cfg.port}/health`;
  }

  status(): SttStatus {
    const exists = this.deps.exists ?? existsSync;
    const bin = this.binaryPath ?? locateSttBinary(this.cfg, exists);
    const finalEngine = detectFinalBackend(this.cfg, exists);
    if (!bin && this.state === "stopped") {
      return {
        state: "missing",
        wsUrl: this.wsUrl,
        healthUrl: this.healthUrl,
        previewEngine: "sherpa-onnx (not installed)",
        finalEngine,
        useGpu: this.cfg.useGpu,
        reason: `Install sherpa-onnx streaming binary + ${this.cfg.previewModel} into ${this.cfg.sttDir} for ~150 ms live preview (0 GB VRAM).`,
        binaryPath: null,
        pid: null,
      };
    }
    return {
      state: this.state,
      wsUrl: this.wsUrl,
      healthUrl: this.healthUrl,
      previewEngine: this.cfg.previewModel,
      finalEngine,
      useGpu: this.cfg.useGpu,
      reason: this.reason,
      binaryPath: bin,
      pid: this.child?.pid ?? null,
    };
  }

  async start(): Promise<SttStatus> {
    if (this.child && (this.state === "ready" || this.state === "loading")) return this.status();
    const exists = this.deps.exists ?? existsSync;
    const bin = locateSttBinary(this.cfg, exists);
    if (!bin) {
      this.state = "missing";
      this.binaryPath = null;
      this.reason = `Missing sherpa-onnx streaming binary in ${this.cfg.sttDir}. Falling back to native/Web Speech.`;
      return this.status();
    }
    this.binaryPath = bin;
    try {
      this.state = "loading";
      this.reason = null;
      const spawnFn = this.deps.spawnFn ?? spawn;
      this.child = spawnFn(bin, buildSherpaArgs(this.cfg, exists), {
        cwd: dirname(bin),
        stdio: "ignore",
        windowsHide: true,
      });
      this.child.on("exit", (code) => {
        this.child = null;
        if (this.state !== "stopped") {
          this.state = "failed";
          this.reason = `STT daemon exited (code ${code ?? "null"}).`;
        }
      });
      for (let i = 0; i < 12; i += 1) {
        if (await this.probe()) break;
        await new Promise((r) => setTimeout(r, 300));
      }
    } catch (err) {
      this.child = null;
      this.state = "failed";
      this.reason = err instanceof Error ? err.message : String(err);
    }
    return this.status();
  }

  async probe(): Promise<boolean> {
    if (this.deps.fetchFn) {
      try {
        const res = await this.deps.fetchFn(this.healthUrl, { signal: AbortSignal.timeout(800) });
        if (res.ok) {
          this.state = "ready";
          this.reason = null;
        }
        return res.ok;
      } catch {
        return false;
      }
    }
    // sherpa-onnx-online-websocket-server speaks WebSocket directly (no HTTP /health endpoint).
    const ok = await new Promise<boolean>((resolve) => {
      const sock = createConnection({ host: this.cfg.host, port: this.cfg.port });
      const done = (val: boolean) => {
        sock.removeAllListeners();
        sock.destroy();
        resolve(val);
      };
      sock.setTimeout(500, () => done(false));
      sock.once("connect", () => done(true));
      sock.once("error", () => done(false));
    });
    if (ok) {
      this.state = "ready";
      this.reason = null;
    }
    return ok;
  }

  stop(): void {
    this.state = "stopped";
    this.reason = null;
    const proc = this.child;
    this.child = null;
    if (proc) {
      try {
        proc.kill();
      } catch {
        /* already exited */
      }
    }
  }
}
