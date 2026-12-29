import { describe, expect, it } from "vitest";
import {
  SttDaemonManager,
  buildSherpaArgs,
  defaultSttConfig,
  detectFinalBackend,
} from "./stt-server.js";

describe("SttDaemonManager (STT-01 / OD-4 Option B)", () => {
  it("reports CPU-fast provider (0 GB VRAM) by default and GPU when opted in", () => {
    const cpuCfg = defaultSttConfig({});
    expect(buildSherpaArgs(cpuCfg)).toContain("--provider=cpu");
    const gpuCfg = defaultSttConfig({ IRIS_STT_GPU: "1" });
    expect(buildSherpaArgs(gpuCfg)).toContain("--provider=cuda");
  });

  it("detects parakeet.dll over whisper.cpp when present", () => {
    const cfg = defaultSttConfig({});
    expect(detectFinalBackend(cfg, (p) => p.endsWith("parakeet.dll"))).toBe("parakeet");
    expect(detectFinalBackend(cfg, (p) => p.endsWith("whisper-cli.exe"))).toBe("whisper.cpp");
    expect(detectFinalBackend(cfg, () => false)).toBe("none");
  });

  it("reports missing state cleanly instead of throwing when binary is absent", async () => {
    const mgr = new SttDaemonManager(defaultSttConfig({}), { exists: () => false });
    const status = mgr.status();
    expect(status.state).toBe("missing");
    expect(status.wsUrl).toBe("ws://127.0.0.1:8082");
    const afterStart = await mgr.start();
    expect(afterStart.state).toBe("missing");
  });
});
