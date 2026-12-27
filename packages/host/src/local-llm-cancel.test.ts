import { describe, expect, it, vi } from "vitest";
import { cancelLocalInstall, trackInstall, untrackInstall } from "./local-llm-install.js";

describe("a running local model install can be cancelled", () => {
  it("reports that nothing is running when no install is in progress", () => {
    const res = cancelLocalInstall("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/no install/i);
  });

  it("stops the pull process it started and reports the cancel", () => {
    const kill = vi.fn();
    trackInstall("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS", { kill });
    const res = cancelLocalInstall("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
    expect(res.ok).toBe(true);
    expect(kill).toHaveBeenCalledTimes(1);
    untrackInstall("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
  });

  it("forgets a finished install, so a later cancel finds nothing to stop", () => {
    const kill = vi.fn();
    trackInstall("gemma4:26b-a4b", { kill });
    untrackInstall("gemma4:26b-a4b");
    expect(cancelLocalInstall("gemma4:26b-a4b").ok).toBe(false);
    expect(kill).not.toHaveBeenCalled();
  });
});
