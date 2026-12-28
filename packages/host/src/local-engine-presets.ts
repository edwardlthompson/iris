/**
 * Optional OpenAI-compatible local engine presets (`vllm`, `sglang`, `mlx-lm`)
 * and lightweight GGUF binary header metadata reader (INSP-15).
 */

export type LocalEnginePreset = {
  id: "vllm" | "sglang" | "mlx-lm";
  label: string;
  defaultPort: number;
  healthPath: string;
  chatPath: string;
  platforms: readonly ("win32" | "linux" | "darwin")[];
};

export const LOCAL_ENGINE_PRESETS: readonly LocalEnginePreset[] = Object.freeze([
  {
    id: "vllm",
    label: "vLLM",
    defaultPort: 8000,
    healthPath: "/health",
    chatPath: "/v1/chat/completions",
    platforms: ["linux", "win32"],
  },
  {
    id: "sglang",
    label: "SGLang",
    defaultPort: 30000,
    healthPath: "/health",
    chatPath: "/v1/chat/completions",
    platforms: ["linux"],
  },
  {
    id: "mlx-lm",
    label: "MLX LM (Apple Silicon)",
    defaultPort: 8080,
    healthPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    platforms: ["darwin"],
  },
]);

export type GgufHeaderInfo = {
  valid: boolean;
  version: number;
  tensorCount: number;
  kvCount: number;
};

/** Parses the 24-byte GGUF v2/v3 header without loading multi-GB model weights. */
export function parseGgufHeader(buf: Uint8Array): GgufHeaderInfo | null {
  if (buf.byteLength < 24) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const magic = String.fromCharCode(buf[0]!, buf[1]!, buf[2]!, buf[3]!);
  if (magic !== "GGUF") return null;
  const version = view.getUint32(4, true);
  const tensorCount = Number(view.getBigUint64(8, true));
  const kvCount = Number(view.getBigUint64(16, true));
  return { valid: version >= 2 && version <= 3, version, tensorCount, kvCount };
}
