import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { backoffMs } from "./backoff.js";
import { MemoryDiscovery } from "./discovery.js";
import { selectActiveRung } from "./ladder.js";
import { RelayClient, RelayServer } from "./relay.js";
import { decodeFrame, encodeFrame } from "./frame.js";

describe("@iris/relay-core ladder", () => {
  it("selects LAN rank 1 first", () => {
    const active = selectActiveRung({ lan: "ws://127.0.0.1:9" });
    expect(active).toEqual({
      rung: "lan",
      rank: 1,
      endpoint: "ws://127.0.0.1:9",
      pinned: false,
    });
  });

  it("backoff doubles then caps", () => {
    expect(backoffMs(0)).toBe(250);
    expect(backoffMs(1)).toBe(500);
    expect(backoffMs(10)).toBe(4_000);
  });
});

describe("@iris/relay-core crypto frame", () => {
  it("round-trips a sealed frame", () => {
    const key = randomBytes(32);
    const sealed = encodeFrame(key, { v: 1, kind: "hello", seq: 1, body: "hi" });
    expect(decodeFrame(key, sealed)).toEqual({ v: 1, kind: "hello", seq: 1, body: "hi" });
  });
});

describe("@iris/relay-core paired WSS", () => {
  it("completes a paired round-trip and survives a dropped socket", async () => {
    const key = randomBytes(32);
    const fingerprint = "123456";
    const discovery = new MemoryDiscovery();
    const server = await new RelayServer({ key, discovery, fingerprint }).start();
    expect(server.activeRung?.rung).toBe("lan");
    expect(server.activeRung?.rank).toBe(1);

    const client = await new RelayClient({ key, discovery, fingerprint }).connect();
    expect(client.activeRung?.rung).toBe("lan");
    const reply = await client.roundTrip("ping-body");
    expect(reply).toBe("ping-body");

    await client.reconnectAfterDrop();
    const again = await client.roundTrip("after-drop");
    expect(again).toBe("after-drop");

    await client.close();
    await server.stop();
  });

  it("passes the handshake headers to onOpen, text frames to onText and binary frames to onBinary", async () => {
    const discovery = new MemoryDiscovery();
    const opened: Array<{ cfRay: unknown; remote: unknown }> = [];
    const texts: string[] = [];
    const binaries: number[] = [];
    const server = await new RelayServer({
      key: randomBytes(32),
      discovery,
      fingerprint: "123456",
      onOpen: (_ws, info) => {
        opened.push({ cfRay: info.headers["cf-ray"], remote: info.remote });
      },
      onText: (_ws, text) => {
        texts.push(text);
      },
      onBinary: (_ws, bytes) => {
        binaries.push(bytes.length);
      },
    }).start();
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}`, {
      headers: { "cf-ray": "abc-SJC" },
    });
    await new Promise<void>((resolve) => ws.once("open", () => resolve()));
    ws.send(JSON.stringify({ type: "status" }));
    ws.send(Buffer.from([1, 2, 3, 4, 5]));
    await new Promise((r) => setTimeout(r, 80));
    expect(opened).toEqual([{ cfRay: "abc-SJC", remote: expect.any(String) }]);
    expect(texts).toEqual(['{"type":"status"}']);
    expect(binaries).toEqual([5]);
    ws.close();
    await server.stop();
  });
});
