import { describe, expect, it } from "vitest";
import { encodeLspMessage, LspFrameReader } from "./pool-lsp-client.js";

describe("LSP wire framing", () => {
  it("prefixes each JSON body with its UTF-8 byte length", () => {
    const body = { jsonrpc: "2.0", id: 1, method: "initialize", params: { name: "é" } };
    const text = encodeLspMessage(body).toString("utf8");
    const json = JSON.stringify(body);
    expect(text.startsWith(`Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n`)).toBe(
      true,
    );
    expect(text.endsWith(json)).toBe(true);
  });

  it("returns every complete message in a chunk and keeps a partial one until the rest arrives", () => {
    const a = encodeLspMessage({ id: 1, result: "a" });
    const b = encodeLspMessage({ id: 2, result: "b" });
    const reader = new LspFrameReader();
    const first = reader.push(Buffer.concat([a, b.subarray(0, 10)]));
    expect(first.map((m) => m.id)).toEqual([1]);
    const second = reader.push(b.subarray(10));
    expect(second.map((m) => m.id)).toEqual([2]);
  });
});
