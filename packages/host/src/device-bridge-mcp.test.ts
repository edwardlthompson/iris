import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleMcpMessage } from "./device-bridge-mcp.js";

async function waitForRequest(dir: string, ms = 2_000): Promise<string> {
  const until = Date.now() + ms;
  for (;;) {
    const hit = readdirSync(dir).find((n) => /^req-.+\.json$/.test(n));
    if (hit) return hit;
    if (Date.now() > until) throw new Error("no request file was written");
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe("device bridge MCP server", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-devmcp-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it("answers initialize with the tools capability and its server name", async () => {
    const r = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "t", version: "0" },
        },
      },
      { dir, timeoutMs: 500, pollMs: 10 },
    );
    expect(r.id).toBe(1);
    expect(r.result.capabilities.tools).toBeDefined();
    expect(r.result.serverInfo.name).toBe("iris_device");
  });

  it("lists device_action with its actions and targets", async () => {
    const r = await handleMcpMessage(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { dir, timeoutMs: 500, pollMs: 10 },
    );
    const tool = r.result.tools.find((t: { name: string }) => t.name === "device_action");
    expect(tool).toBeDefined();
    expect(tool.inputSchema.required).toEqual(["action"]);
    expect(tool.inputSchema.properties.action.enum).toContain("node_capabilities");
    expect(tool.inputSchema.properties.target.enum).toEqual(["android", "desktop", "any"]);
  });

  it("writes a request file, waits for the host's answer and returns it as text", async () => {
    const pending = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "device_action",
          arguments: { action: "node_capabilities", target: "desktop" },
        },
      },
      { dir, timeoutMs: 2_000, pollMs: 10 },
    );
    const req = await waitForRequest(dir);
    const id = req.slice("req-".length, -".json".length);
    writeFileSync(
      join(dir, `res-${id}.tmp`),
      JSON.stringify({ ok: true, data: "desktop: Iris 1.1.1" }),
    );
    renameSync(join(dir, `res-${id}.tmp`), join(dir, `res-${id}.json`));
    const r = await pending;
    expect(r.result.isError).toBeFalsy();
    expect(r.result.content[0].text).toBe("desktop: Iris 1.1.1");
    expect(existsSync(join(dir, req))).toBe(false);
  });

  it("refuses an unknown action without writing a request", async () => {
    const r = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "device_action", arguments: { action: "format_disk" } },
      },
      { dir, timeoutMs: 500, pollMs: 10 },
    );
    expect(r.result.isError).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("returns an error and removes its request when the host never answers", async () => {
    const r = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "device_action",
          arguments: { action: "node_capabilities", target: "desktop" },
        },
      },
      { dir, timeoutMs: 100, pollMs: 10 },
    );
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toContain("did not answer");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("sends no response to a notification", async () => {
    expect(
      await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, { dir }),
    ).toBeNull();
  });
});
