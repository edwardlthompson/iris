import {
  defaultRunner,
  probeHardware,
  type CommandRunner,
  type HardwareReport,
} from "./image-hardware.js";
import type { VramCheckResult } from "./llamacpp-server.js";

export const LLAMACPP_MIN_FREE_VRAM_GB = 20;

export type VramGuardOptions = {
  minFreeVramGb?: number;
  probe?: () => Promise<HardwareReport>;
  run?: CommandRunner;
};

/**
 * Reuses the existing image-hardware.ts VRAM probe (ComfyUI path) to prevent spawning llama-server
 * when free VRAM is below the floor (S92-04 / brief S91-04). Always re-probes on each call.
 */
export async function checkLlamacppVram(opts: VramGuardOptions = {}): Promise<VramCheckResult> {
  const minGb = opts.minFreeVramGb ?? LLAMACPP_MIN_FREE_VRAM_GB;
  const hw = opts.probe
    ? await opts.probe()
    : await probeHardware({ run: opts.run ?? defaultRunner });
  const freeMb = hw.gpu?.vramFreeMb ?? null;
  if (freeMb === null) return { ok: true, freeGb: null };
  const freeGb = Math.floor((freeMb / 1024) * 10) / 10;
  if (freeGb < minGb) {
    return {
      ok: false,
      freeGb,
      reason: `ComfyUI is holding VRAM (${freeGb} GB free, ${minGb} needed)`,
      action: "stop_comfyui",
    };
  }
  return { ok: true, freeGb };
}

/** Creates a fresh vramGuard callback compatible with createLlamacppSupervisor({ vramGuard }). */
export function createLlamacppVramGuard(
  opts: VramGuardOptions = {},
): () => Promise<VramCheckResult> {
  return () => checkLlamacppVram(opts);
}
