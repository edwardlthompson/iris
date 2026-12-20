import { describe, expect, it } from "vitest";
import { buildClaudeArgs } from "./cli-runtime.js";

describe("buildClaudeArgs MCP options (device bridge)", () => {
  it("loads the MCP config file and allows that server's tools", () => {
    const args = buildClaudeArgs("use the device", undefined, undefined, {
      viaStdin: true,
      mcpConfig: "/home/u/.iris/device-bridge/run-1/mcp.json",
      allowedTools: ["mcp__iris_device"],
    });
    const c = args.indexOf("--mcp-config");
    expect(c).toBeGreaterThan(-1);
    expect(args[c + 1]).toBe("/home/u/.iris/device-bridge/run-1/mcp.json");
    const t = args.indexOf("--allowedTools");
    expect(t).toBeGreaterThan(-1);
    expect(args[t + 1]).toBe("mcp__iris_device");
  });

  it("adds no MCP flags when none are given", () => {
    const args = buildClaudeArgs("plain");
    expect(args).not.toContain("--mcp-config");
    expect(args).not.toContain("--allowedTools");
  });
});
