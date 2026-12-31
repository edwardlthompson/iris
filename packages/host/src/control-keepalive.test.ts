import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { createPairLimiter, NEW_DEVICES_PER_HOUR } from "./control-auth.js";
import { createControlHandler } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";

// The control handler starts Claude Code's permission watch and never stops it. Keep it off the live Iris folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly wire: Array<string | Uint8Array> = [];
  send(data: string | Uint8Array): void {
    this.wire.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  get frames(): Array<Record<string, unknown>> {
    return this.wire
      .filter((w): w is string => typeof w === "string")
      .map((w) => JSON.parse(w) as Record<string, unknown>);
  }
}

const CODE = "000000";
const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };

describe("keep-alive and pairing bookkeeping on the host (Dec 2026)", () => {
  let root: string;
  let devices: string;
  let savedHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-keepalive-"));
    devices = join(root, "devices.json");
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root;
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(root, { recursive: true, force: true });
  });

  function makeHandler() {
    const pairing = {
      pair: (presented: string) =>
        presented === CODE
          ? { ok: true, sessionId: CODE, fingerprint: CODE }
          : { ok: false, reason: "fingerprint_mismatch" },
    } as unknown as PairingService;
    return createControlHandler({
      pairing,
      fingerprint: CODE,
      stateDir: root,
      requireApproval: false,
    });
  }

  function challengeOf(ws: FakeSocket): string {
    const challenge = ws.frames.find((f) => f.type === "challenge");
    expect(challenge).toBeDefined();
    return String(challenge?.nonce);
  }

  it("answers a paired phone's keep-alive ping with a sealed pong, so an idle tunnel socket keeps moving", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = challengeOf(ws);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    // After pairing, the phone's frames are sealed with the session key, the host's replies too.
    const key = sessionKeyFor(token, nonce);
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "ping" })),
    );
    const sealed = ws.wire
      .filter((w): w is Uint8Array => w instanceof Uint8Array)
      .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);
    expect(sealed.map((f) => f.type)).toContain("paired");
    expect(sealed.map((f) => f.type)).toContain("pong");
  });

  it("stops one address pairing by code over and over: the next new device past the hourly limit is refused", async () => {
    const handle = makeHandler();
    for (let i = 0; i < NEW_DEVICES_PER_HOUR; i += 1) {
      const ws = new FakeSocket();
      handle.open(ws as unknown as WebSocket, LAN);
      await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: CODE }));
      expect(ws.frames.some((f) => f.type === "paired")).toBe(true);
    }
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: CODE }));
    expect(ws.frames.some((f) => f.type === "error" && f.reason === "too_many_pairs")).toBe(true);
    expect(JSON.parse(readFileSync(devices, "utf8"))).toHaveLength(NEW_DEVICES_PER_HOUR);
  });

  it("does not answer a ping from a socket that has not paired", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "ping" }));
    expect(ws.frames.some((f) => f.type === "pong")).toBe(false);
  });

  it("records a paired phone as seen when its proof is accepted", async () => {
    const token = await issueDeviceToken(devices);
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    const records = JSON.parse(readFileSync(devices, "utf8")) as Array<Record<string, unknown>>;
    records[0]!.pairedAt = twoHoursAgo;
    records[0]!.lastSeenAt = twoHoursAgo;
    writeFileSync(devices, JSON.stringify(records));

    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, challengeOf(ws)) }),
    );
    const after = (JSON.parse(readFileSync(devices, "utf8")) as Array<{ lastSeenAt?: string }>)[0]!;
    expect(after.lastSeenAt).toBeDefined();
    expect(Date.now() - Date.parse(after.lastSeenAt!)).toBeLessThan(60_000);
  });
});

describe("the per-address pairing limit (Dec 15 2026: 595 code pairings in one day)", () => {
  it("allows the set number of new devices per address in a window, then refuses", () => {
    let t = 0;
    const limiter = createPairLimiter({ max: 3, windowMs: 60_000, now: () => t });
    expect([
      limiter.allow("10.0.0.50"),
      limiter.allow("10.0.0.50"),
      limiter.allow("10.0.0.50"),
    ]).toEqual([true, true, true]);
    expect(limiter.allow("10.0.0.50")).toBe(false);
    expect(limiter.allow("10.0.0.51")).toBe(true);
    t = 61_000;
    expect(limiter.allow("10.0.0.50")).toBe(true);
  });
});
