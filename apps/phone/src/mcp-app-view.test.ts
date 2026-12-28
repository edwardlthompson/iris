import { describe, expect, it } from "vitest";
import {
  buildCspMetaContent,
  createUiCapabilities,
  injectUiCsp,
  MCP_UI_EXTENSION,
  validateMcpAppMessage,
} from "../www/mcp-app-view.js";

describe("mcp-app-view io.modelcontextprotocol/ui compliance (INSP-30)", () => {
  it("exposes UI capability negotiation metadata", () => {
    const caps = createUiCapabilities();
    expect(caps.extensions[MCP_UI_EXTENSION].mimeTypes).toContain("text/html;profile=mcp-app");
  });

  it("injects strict CSP meta and allows only valid https origins", () => {
    const csp = buildCspMetaContent({
      connectDomains: ["https://api.example.com", "javascript:alert(1)", "http://insecure.local"],
    });
    expect(csp).toContain("connect-src https://api.example.com");
    expect(csp).not.toContain("javascript:");
    expect(csp).not.toContain("http://insecure.local");
    const wrapped = injectUiCsp("<div>hi</div>");
    expect(wrapped).toContain('http-equiv="Content-Security-Policy"');
  });

  it("validates postMessage schema and enforces payload cap", () => {
    expect(
      validateMcpAppMessage({ jsonrpc: "2.0", method: "ui/resize", params: { h: 300 } }),
    ).not.toBeNull();
    expect(validateMcpAppMessage({ type: "ready" })).not.toBeNull();
    expect(validateMcpAppMessage("raw")).toBeNull();
    expect(validateMcpAppMessage({ type: "huge", data: "x".repeat(40_000) })).toBeNull();
  });
});
