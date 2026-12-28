export const LLAMACPP_DEFAULT_CONTEXT = 32768;
export const LLAMACPP_MIN_CONTEXT = 8192;
export const LLAMACPP_MAX_CONTEXT = 65536;
export const LLAMACPP_DEFAULT_PORT = 8080;
export const LLAMACPP_HOST = "127.0.0.1";

export type LlamacppLaunchPrefs = {
  context?: number | undefined;
  port?: number | undefined;
  /** Optional hybrid CPU/GPU MoE offload layer count (`--n-cpu-moe`, INSP-13). */
  nCpuMoe?: number | undefined;
  /** Optional multi-GPU tensor split ratio (`--tensor-split`, e.g. `"0.6,0.4"`, INSP-13). */
  tensorSplit?: string | undefined;
};

/** Clamps context length into [8192, 65536], defaulting to 32768. */
export function clampLlamacppContext(raw?: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return LLAMACPP_DEFAULT_CONTEXT;
  const rounded = Math.round(raw);
  if (rounded < LLAMACPP_MIN_CONTEXT) return LLAMACPP_MIN_CONTEXT;
  if (rounded > LLAMACPP_MAX_CONTEXT) return LLAMACPP_MAX_CONTEXT;
  return rounded;
}

/** Validates port in [1024, 65535], defaulting to 8080. */
export function normalizeLlamacppPort(raw?: number): number {
  if (typeof raw !== "number" || !Number.isInteger(raw)) return LLAMACPP_DEFAULT_PORT;
  if (raw < 1024 || raw > 65535) return LLAMACPP_DEFAULT_PORT;
  return raw;
}

export function llamacppHealthUrl(port?: number): string {
  return `http://${LLAMACPP_HOST}:${normalizeLlamacppPort(port)}/health`;
}

/**
 * Canonical llama-server launch argv (S92-03 / brief S91-03).
 * Full GPU offload (-ngl 99), q8_0 KV cache on both sides, --jinja for tool calling, no --n-cpu-moe.
 */
export function buildLlamacppArgs(modelPath: string, prefs: LlamacppLaunchPrefs = {}): string[] {
  const context = clampLlamacppContext(prefs.context);
  const port = normalizeLlamacppPort(prefs.port);
  const args = [
    "-m",
    modelPath,
    "-c",
    String(context),
    "-fa",
    "on",
    "--jinja",
    "-ngl",
    "99",
    "--cache-type-k",
    "q8_0",
    "--cache-type-v",
    "q8_0",
    "--parallel",
    "1",
    "--host",
    LLAMACPP_HOST,
    "--port",
    String(port),
  ];
  if (typeof prefs.nCpuMoe === "number" && Number.isInteger(prefs.nCpuMoe) && prefs.nCpuMoe > 0) {
    args.push("--n-cpu-moe", String(prefs.nCpuMoe));
  }
  if (prefs.tensorSplit && /^\d+(?:\.\d+)?(?:,\d+(?:\.\d+)?)+$/.test(prefs.tensorSplit.trim())) {
    args.push("--tensor-split", prefs.tensorSplit.trim());
  }
  return args;
}
