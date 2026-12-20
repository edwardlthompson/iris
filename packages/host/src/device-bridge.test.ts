import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseDeviceRequest, startDeviceBridge, startRunDeviceBridge } from "./device-bridge.js";

async function waitFor(check: () => boolean, ms = 2_000): Promise<void> {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error("timed out waiting for the bridge");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("parseDeviceRequest (device_action input)", () => {
  it("accepts a known action and target", () => {
    expect(parseDeviceRequest({ action: "node_capabilities", target: "desktop" })).toEqual({
      ok: true,
      input: { action: "node_capabilities", target: "desktop" },
    });
  });

  it("refuses an unknown action, an unknown target and a bad selector", () => {
    expect(parseDeviceRequest({ action: "format_disk" }).ok).toBe(false);
    expect(parseDeviceRequest({ action: "ui_snapshot", target: "tablet" }).ok).toBe(false);
    expect(parseDeviceRequest({ action: "ui_click", selector: 5 }).ok).toBe(false);
    expect(parseDeviceRequest({ action: "ui_click" }).ok).toBe(false);
  });

  it("requires http or https for open_url and a text field for ui_fill", () => {
    expect(parseDeviceRequest({ action: "open_url", url: "file:///etc/passwd" }).ok).toBe(false);
    expect(parseDeviceRequest({ action: "open_url", url: "https://example.com" }).ok).toBe(true);
    expect(parseDeviceRequest({ action: "ui_fill", selector: "#q" }).ok).toBe(false);
    expect(parseDeviceRequest({ action: "ui_fill", selector: "#q", text: "hi" }).ok).toBe(true);
  });

  it("caps long text and selectors", () => {
    expect(
      parseDeviceRequest({ action: "ui_fill", selector: "#q", text: "x".repeat(4_001) }).ok,
    ).toBe(false);
    expect(parseDeviceRequest({ action: "ui_click", selector: "a".repeat(301) }).ok).toBe(false);
  });
});

describe("the device bridge", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-devbridge-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it("answers a request file with the node result and removes the request", async () => {
    const seen: unknown[] = [];
    const bridge = startDeviceBridge(
      dir,
      async (input) => {
        seen.push(input);
        return { ok: true, data: "desktop: Iris" };
      },
      10,
    );
    writeFileSync(
      join(dir, "req-a1.json"),
      JSON.stringify({ action: "node_capabilities", target: "desktop" }),
    );
    await waitFor(() => existsSync(join(dir, "res-a1.json")));
    bridge.stop();
    expect(seen).toEqual([{ action: "node_capabilities", target: "desktop" }]);
    expect(JSON.parse(readFileSync(join(dir, "res-a1.json"), "utf8"))).toEqual({
      ok: true,
      data: "desktop: Iris",
    });
    expect(existsSync(join(dir, "req-a1.json"))).toBe(false);
  });

  it("answers an invalid request with a refusal and never dispatches it", async () => {
    const seen: unknown[] = [];
    const bridge = startDeviceBridge(
      dir,
      async (input) => {
        seen.push(input);
        return { ok: true };
      },
      10,
    );
    writeFileSync(join(dir, "req-b1.json"), JSON.stringify({ action: "format_disk" }));
    await waitFor(() => existsSync(join(dir, "res-b1.json")));
    bridge.stop();
    expect(seen).toEqual([]);
    const res = JSON.parse(readFileSync(join(dir, "res-b1.json"), "utf8"));
    expect(res.ok).toBe(false);
    expect(String(res.error)).toContain("Refused");
  });

  it("stops answering once stopped", async () => {
    const seen: unknown[] = [];
    const bridge = startDeviceBridge(
      dir,
      async (input) => {
        seen.push(input);
        return { ok: true };
      },
      10,
    );
    bridge.stop();
    writeFileSync(join(dir, "req-c1.json"), JSON.stringify({ action: "node_capabilities" }));
    await new Promise((r) => setTimeout(r, 80));
    expect(seen).toEqual([]);
    expect(existsSync(join(dir, "res-c1.json"))).toBe(false);
  });
});

describe("startRunDeviceBridge (one bridge per Claude run)", () => {
  it("writes an MCP config that serves this run's folder, allows only device_action, and removes the folder on stop", () => {
    const base = mkdtempSync(join(tmpdir(), "iris-devrun-"));
    try {
      const run = startRunDeviceBridge({ stateDir: base, dispatch: async () => ({ ok: true }) });
      const cfg = JSON.parse(readFileSync(run.mcpConfig, "utf8")) as {
        mcpServers: Record<
          string,
          { type: string; command: string; args: string[]; env: Record<string, string> }
        >;
      };
      const server = cfg.mcpServers.iris_device;
      expect(server?.type).toBe("stdio");
      expect(server?.command).toBe(process.execPath);
      expect(server?.args[0]).toMatch(/device-bridge-mcp-serve\.js$/);
      expect(server?.env.IRIS_DEVICE_BRIDGE_DIR).toBe(run.dir);
      expect(run.dir.startsWith(join(base, "device-bridge"))).toBe(true);
      expect(run.allowedTools).toEqual(["mcp__iris_device__device_action"]);
      run.stop();
      expect(existsSync(run.dir)).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
