/**
 * Shared runtime helper that ensures the supervised local `llama-server` is healthy before any
 * `llamacpp` turn or fallback runs (connects llamacpp-server/flags/vram-guard/install together).
 */
import { existsSync } from "node:fs";
import { irisHome } from "./iris-home.js";
import { buildLlamacppArgs, LLAMACPP_DEFAULT_PORT } from "./llamacpp-flags.js";
import { readSelectedLlamacppModel } from "./llamacpp-install.js";
import { createLlamacppSupervisor } from "./llamacpp-server.js";
import { createLlamacppVramGuard } from "./llamacpp-vram-guard.js";

export const sharedLlamacppSupervisor = createLlamacppSupervisor({
  vramGuard: createLlamacppVramGuard(),
});

export type EnsureLlamacppResult =
  | {
      ok: true;
      baseUrl: string;
      modelId: string;
      modelPath: string;
      reused: boolean;
    }
  | {
      ok: false;
      state: "no_model" | "no_binary" | "low_vram" | "failed";
      reason: string;
      action?: string | undefined;
    };

/** Ensures the selected local GGUF is loaded on `llama-server`, reusing an already-healthy port. */
export async function ensureLlamacppReady(opts?: {
  port?: number;
  context?: number;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}): Promise<EnsureLlamacppResult> {
  const port = opts?.port ?? LLAMACPP_DEFAULT_PORT;
  const baseUrl = `http://127.0.0.1:${port}`;
  const sel = readSelectedLlamacppModel(irisHome());
  if (!sel || !existsSync(sel.modelPath)) {
    return {
      ok: false,
      state: "no_model",
      reason: "No llama.cpp model is installed. Download Muse Glimmer 1.5 in Legs.",
    };
  }
  const fetchFn = opts?.fetchFn ?? fetch;
  try {
    const health = await fetchFn(`${baseUrl}/health`, { signal: AbortSignal.timeout(1500) });
    if (health.status === 200) {
      return {
        ok: true,
        baseUrl,
        modelId: sel.modelId,
        modelPath: sel.modelPath,
        reused: true,
      };
    }
  } catch {
    /* not running yet — spawn via supervisor */
  }
  const started = await sharedLlamacppSupervisor.start({
    port,
    args: buildLlamacppArgs(sel.modelPath, { port, context: opts?.context }),
    modelName: sel.modelId,
    ...(opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
  if (!started.ok) {
    return {
      ok: false,
      state: started.state,
      reason: started.reason,
      ...(started.action ? { action: started.action } : {}),
    };
  }
  return {
    ok: true,
    baseUrl,
    modelId: sel.modelId,
    modelPath: sel.modelPath,
    reused: started.reused,
  };
}
