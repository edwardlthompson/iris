import { EventEmitter } from "node:events";
import { randomBytes } from "node:crypto";
import type { WebSocket } from "ws";
import { describe, expect, it, vi } from "vitest";
import { openText } from "@iris/relay-core";
import { sendJson, sessionKeyOf, setSessionKey } from "./control-channel.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, which here is the live Iris folder. This stub keeps it off that folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: Array<string | Uint8Array> = [];
  send(data: string | Uint8Array): void {
    this.sent.push(data);
  }
}

describe("control channel", () => {
  it("sends plain JSON until the socket has a session key, then sealed binary frames", () => {
    const ws = new FakeSocket();
    sendJson(ws as unknown as WebSocket, { type: "first" });
    const key = new Uint8Array(randomBytes(32));
    setSessionKey(ws as unknown as WebSocket, key);
    expect(sessionKeyOf(ws as unknown as WebSocket)).toBe(key);
    sendJson(ws as unknown as WebSocket, { type: "second" });
    expect(ws.sent[0]).toBe('{"type":"first"}');
    const sealed = ws.sent[1];
    expect(sealed).toBeInstanceOf(Uint8Array);
    expect(JSON.parse(openText(key, sealed as Uint8Array))).toEqual({ type: "second" });
  });

  it("keeps one session key per socket", () => {
    const a = new FakeSocket() as unknown as WebSocket;
    const b = new FakeSocket() as unknown as WebSocket;
    setSessionKey(a, new Uint8Array(32).fill(1));
    expect(sessionKeyOf(b)).toBeUndefined();
  });
});
