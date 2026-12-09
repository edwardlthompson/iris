import { describe, expect, it } from "vitest";
import { installVoiceEngine, stopVoiceServer, voiceEngineStatus } from "./voice-install.js";

// Installs the real engine: a private Python environment, its packages, the model files, and a running server.
// It downloads about 350 MB the first time, so it runs only when IRIS_VOICE_E2E=1 is set.
const enabled = process.env.IRIS_VOICE_E2E === "1";

describe.skipIf(!enabled)("voice engine install (end to end)", () => {
  it("installs Kokoro, starts its server, and reports it running", async () => {
    const steps: string[] = [];
    const res = await installVoiceEngine("kokoro", (ev) => {
      steps.push(`${ev.stage}:${ev.pct}:${ev.phase}`);
    });
    expect(res.message).toBeTruthy();
    expect(res.ok, res.message).toBe(true);
    expect(steps.some((s) => s.endsWith(":ready"))).toBe(true);
    const status = await voiceEngineStatus("kokoro");
    expect(status?.installed).toBe(true);
    expect(status?.running).toBe(true);
    stopVoiceServer();
  }, 900_000);
});
