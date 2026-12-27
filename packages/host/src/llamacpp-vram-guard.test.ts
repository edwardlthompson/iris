import { describe, expect, it, vi } from "vitest";
import type { HardwareReport } from "./image-hardware.js";
import { createLlamacppSupervisor } from "./llamacpp-server.js";
import { checkLlamacppVram, createLlamacppVramGuard } from "./llamacpp-vram-guard.js";

function hwWithFreeGb(freeGb: number): HardwareReport {
  return {
    gpu: {
      vendor: "nvidia",
      name: "NVIDIA GeForce RTX 4090",
      vramTotalMb: 24 * 1024,
      vramFreeMb: Math.round(freeGb * 1024),
    },
    ramMb: 65536,
    cpuCores: 16,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: 500_000,
    probedAt: Date.now(),
  };
}

describe("llamacpp VRAM guard (S92-04 / brief S91-04)", () => {
  it("refuses spawn at 19 GB free, spawns at 21 GB free, and clears after ComfyUI stops", async () => {
    let freeGb = 19;
    const probe = vi.fn(async () => hwWithFreeGb(freeGb));
    const spawnFn = vi.fn(() => ({ pid: 777 }));
    const sup = createLlamacppSupervisor({
      exists: () => true,
      spawnFn,
      vramGuard: createLlamacppVramGuard({ probe }),
      fetchFn: (async () => new Response("ok", { status: 200 })) as unknown as typeof fetch,
    });

    const denied = await sup.start({ port: 8083, pollMs: 1 });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.state).toBe("low_vram");
      expect(denied.reason).toBe("ComfyUI is holding VRAM (19 GB free, 20 needed)");
      expect(denied.action).toBe("stop_comfyui");
    }
    expect(spawnFn).not.toHaveBeenCalled();

    // ComfyUI stops and frees VRAM -> next check allows spawn.
    freeGb = 21;
    const allowed = await sup.start({ port: 8083, pollMs: 1 });
    expect(allowed.ok).toBe(true);
    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(await checkLlamacppVram({ probe })).toEqual({ ok: true, freeGb: 21 });
    expect(probe).toHaveBeenCalledTimes(3);
  });
});
