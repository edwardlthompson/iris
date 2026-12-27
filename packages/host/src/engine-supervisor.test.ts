import { describe, expect, it, vi } from "vitest";
import {
  createLlamacppEngineAdapter,
  createMultiEngineSupervisor,
  type EngineAdapter,
} from "./engine-supervisor.js";
import type { createLlamacppSupervisor } from "./llamacpp-server.js";

describe("multi-engine supervisor (S93-04 / LLM-Manager MIT)", () => {
  it("drives two stub engines independently so a failure on one never blocks the other", async () => {
    const broken: EngineAdapter = {
      id: "broken",
      label: "Broken Engine",
      start: async () => {
        throw new Error("out of VRAM");
      },
      stop: async () => true,
    };
    const healthy: EngineAdapter = {
      id: "healthy",
      label: "Healthy Engine",
      start: async () => ({ ok: true }),
      stop: async () => true,
    };
    const sup = createMultiEngineSupervisor([broken, healthy], {
      readGpu: async () => ({
        name: "RTX 4090",
        totalMb: 24_564,
        usedMb: 1_500,
        freeMb: 23_064,
      }),
    });

    expect(sup.statusAll().map((s) => s.state)).toEqual(["stopped", "stopped"]);
    const [r1, r2] = await Promise.all([sup.start("broken"), sup.start("healthy")]);
    expect(r1.state).toBe("failed");
    expect(r1.reason).toBe("out of VRAM");
    expect(r2.state).toBe("ready");
    expect(sup.status("healthy")?.state).toBe("ready");

    const gpu = await sup.readGpu();
    expect(gpu.freeMb).toBe(23_064);

    await sup.stop("healthy");
    expect(sup.status("healthy")?.state).toBe("stopped");
    expect(sup.status("broken")?.state).toBe("failed");
  });

  it("wraps createLlamacppSupervisor as the first concrete EngineAdapter", async () => {
    const fakeLlamacpp = {
      getInstance: vi.fn(() => null),
      start: vi.fn(async () => ({
        ok: true as const,
        state: "ready" as const,
        port: 8080,
        pid: 123,
        binary: "llama-server",
        logPath: "log",
        healthUrl: "http://127.0.0.1:8080/health",
        reused: false,
      })),
      stop: vi.fn(async () => true),
    } as unknown as ReturnType<typeof createLlamacppSupervisor>;

    const sup = createMultiEngineSupervisor([
      createLlamacppEngineAdapter(fakeLlamacpp, { port: 8080 }),
    ]);
    const started = await sup.start("llamacpp");
    expect(started.state).toBe("ready");
    await sup.stop("llamacpp");
    expect(sup.status("llamacpp")?.state).toBe("stopped");
  });
});
