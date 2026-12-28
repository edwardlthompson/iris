/**
 * Multi-engine supervision state machine and GPU monitor read (S93-04 / brief S92-04).
 * Pattern adapted from benji0383/LLM-Manager (MIT, commit a536608d4c1564c03c3cf524dd7db07fac6acc70; see NOTICE).
 */
import { defaultRunner, probeHardware } from "./image-hardware.js";
import type { createLlamacppSupervisor } from "./llamacpp-server.js";

export type EngineState = "stopped" | "loading" | "ready" | "failed";

export type GpuMonitorReading = {
  name: string | null;
  totalMb: number | null;
  usedMb: number | null;
  freeMb: number | null;
};

export type EngineSnapshot = {
  id: string;
  label: string;
  state: EngineState;
  reason: string | null;
  updatedAt: number;
};

export type EngineStartOutcome = { ok: true } | { ok: false; reason: string };

export interface EngineAdapter {
  id: string;
  label: string;
  start(): Promise<EngineStartOutcome>;
  stop(): Promise<boolean>;
}

export type MultiEngineSupervisorOpts = {
  readGpu?: () => Promise<GpuMonitorReading>;
  now?: () => number;
};

export async function defaultReadGpu(): Promise<GpuMonitorReading> {
  const hw = await probeHardware({ run: defaultRunner });
  const totalMb = hw.gpu?.vramTotalMb ?? null;
  const freeMb = hw.gpu?.vramFreeMb ?? null;
  const usedMb = totalMb !== null && freeMb !== null ? Math.max(0, totalMb - freeMb) : null;
  return { name: hw.gpu?.name ?? null, totalMb, usedMb, freeMb };
}

/**
 * Supervises multiple inference engines independently using the common four-state lifecycle:
 * stopped -> loading -> ready | failed. A failure or throw on one engine never blocks another.
 */
export function createMultiEngineSupervisor(
  adapters: readonly EngineAdapter[],
  opts: MultiEngineSupervisorOpts = {},
) {
  const now = opts.now ?? Date.now;
  const readGpuFn = opts.readGpu ?? defaultReadGpu;
  const registry = new Map<string, EngineAdapter>();
  const states = new Map<string, EngineSnapshot>();

  for (const adapter of adapters) {
    registry.set(adapter.id, adapter);
    states.set(adapter.id, {
      id: adapter.id,
      label: adapter.label,
      state: "stopped",
      reason: null,
      updatedAt: now(),
    });
  }

  function setSnapshot(id: string, state: EngineState, reason: string | null): EngineSnapshot {
    const adapter = registry.get(id)!;
    const snap: EngineSnapshot = { id, label: adapter.label, state, reason, updatedAt: now() };
    states.set(id, snap);
    return snap;
  }

  return {
    status(id: string): EngineSnapshot | null {
      return states.get(id) ?? null;
    },

    statusAll(): EngineSnapshot[] {
      return [...states.values()];
    },

    async readGpu(): Promise<GpuMonitorReading> {
      return readGpuFn();
    },

    async start(id: string): Promise<EngineSnapshot> {
      const adapter = registry.get(id);
      if (!adapter) {
        return {
          id,
          label: id,
          state: "failed",
          reason: `Unknown engine: ${id}`,
          updatedAt: now(),
        };
      }
      setSnapshot(id, "loading", null);
      try {
        const res = await adapter.start();
        if (res.ok) return setSnapshot(id, "ready", null);
        return setSnapshot(id, "failed", res.reason);
      } catch (err) {
        return setSnapshot(id, "failed", err instanceof Error ? err.message : String(err));
      }
    },

    async stop(id: string): Promise<EngineSnapshot | null> {
      const adapter = registry.get(id);
      if (!adapter) return null;
      try {
        await adapter.stop();
        return setSnapshot(id, "stopped", null);
      } catch (err) {
        return setSnapshot(id, "failed", err instanceof Error ? err.message : String(err));
      }
    },
  };
}

/** First concrete EngineAdapter implementation: wraps the existing llama.cpp server supervisor. */
export function createLlamacppEngineAdapter(
  supervisor: ReturnType<typeof createLlamacppSupervisor>,
  opts: Parameters<ReturnType<typeof createLlamacppSupervisor>["start"]>[0] = {},
): EngineAdapter {
  const port = opts.port;
  return {
    id: "llamacpp",
    label: "llama.cpp (local)",
    async start(): Promise<EngineStartOutcome> {
      const res = await supervisor.start(opts);
      if (res.ok) return { ok: true };
      return { ok: false, reason: res.reason };
    },
    async stop(): Promise<boolean> {
      return supervisor.stop(port);
    },
  };
}

/** Health-probing adapter for local HTTP engines (Ollama, ComfyUI, Kokoro/Audio, vLLM, SGLang) (INSP-12). */
export function createEndpointEngineAdapter(opts: {
  id: string;
  label: string;
  healthUrl: string;
  fetchFn?: typeof fetch;
}): EngineAdapter {
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  return {
    id: opts.id,
    label: opts.label,
    async start() {
      try {
        const res = await fetchFn(opts.healthUrl, { signal: AbortSignal.timeout(4_000) });
        return res.ok ? { ok: true } : { ok: false, reason: `${opts.label} HTTP ${res.status}` };
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : String(err) };
      }
    },
    async stop() {
      return true;
    },
  };
}

/** Registers Iris's default local engine set (ollama, comfyui, audio, plus optional extra) (INSP-12). */
export function registerDefaultEngines(opts?: {
  ollamaUrl?: string;
  comfyUrl?: string;
  audioUrl?: string;
  extra?: readonly EngineAdapter[];
  supervisorOpts?: MultiEngineSupervisorOpts;
}) {
  const adapters: EngineAdapter[] = [
    ...(opts?.extra ?? []),
    createEndpointEngineAdapter({
      id: "ollama",
      label: "Ollama (Local)",
      healthUrl: opts?.ollamaUrl ?? "http://127.0.0.1:11434/api/tags",
    }),
    createEndpointEngineAdapter({
      id: "comfyui",
      label: "ComfyUI (Image & Video)",
      healthUrl: opts?.comfyUrl ?? "http://127.0.0.1:8188/system_stats",
    }),
    createEndpointEngineAdapter({
      id: "audio",
      label: "Audio / Voice (Kokoro)",
      healthUrl: opts?.audioUrl ?? "http://127.0.0.1:8880/v1/models",
    }),
  ];
  return createMultiEngineSupervisor(adapters, opts?.supervisorOpts);
}
