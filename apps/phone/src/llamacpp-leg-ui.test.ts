import { describe, expect, it } from "vitest";
import {
  LLAMACPP_HEALTH_STATES,
  llamacppHealthRowHtml,
  llamacppHealthView,
} from "../www/llamacpp-health-model.js";

describe("llama.cpp health UI states (S92-08 / brief S91-08)", () => {
  it("exposes all seven health states with reason, action, and never hides a failed leg", () => {
    expect(LLAMACPP_HEALTH_STATES).toEqual([
      "ready",
      "loading",
      "stopped",
      "no_binary",
      "low_vram",
      "model_missing",
      "failed",
    ]);
    for (const state of LLAMACPP_HEALTH_STATES) {
      const v = llamacppHealthView({ state });
      expect(v.state).toBe(state);
      expect(v.reason.length).toBeGreaterThan(0);
      expect(v.actionLabel.length).toBeGreaterThan(0);
      expect(v.hidden).toBe(false);
    }
    const failed = llamacppHealthView({ state: "failed", reason: "port 8080 crashed" });
    expect(failed.dimmed).toBe(true);
    expect(failed.hidden).toBe(false);
    const html = llamacppHealthRowHtml({ state: "failed", reason: "port 8080 crashed" });
    expect(html).toContain('data-llamacpp-state="failed"');
    expect(html).toContain("is-dimmed");
    expect(html).toContain("port 8080 crashed");
    expect(html).not.toContain(" hidden");
  });

  it("shows ComfyUI VRAM reason and Stop ComfyUI action when VRAM is low", () => {
    const v = llamacppHealthView({
      state: "low_vram",
      reason: "ComfyUI is holding VRAM (19 GB free, 20 needed)",
    });
    expect(v.action).toBe("stop_comfyui");
    expect(v.actionLabel).toBe("Stop ComfyUI");
    expect(v.dimmed).toBe(true);
  });
});
