import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MemoryDiscovery,
  RelayServer,
  openText,
  proofFor,
  seal,
  sealText,
  sessionKeyFor,
} from "@iris/relay-core";
import { createControlHandler } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, which here is the live Iris folder. This stub keeps it off that folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

const CODE = "000000";
const MARKER = "PROMPT-MARKER-7f3a";

/** Every frame that arrives on the socket, as bytes, in order. */
function inbox(ws: WebSocket): Buffer[] {
  const frames: Buffer[] = [];
  ws.on("message", (data) => {
    frames.push(Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer));
  });
  return frames;
}

async function until(check: () => boolean, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting for a frame");
    await new Promise((r) => setTimeout(r, 15));
  }
}

/** The sealed frames that have arrived so far, opened with the session key. */
function opened(frames: Buffer[], key: Uint8Array): Array<Record<string, unknown>> {
  return frames.map((f) => {
    try {
      return JSON.parse(openText(key, f)) as Record<string, unknown>;
    } catch {
      return {};
    }
  });
}

describe("control plane over a real socket", () => {
  let root: string;
  let relay: RelayServer;
  let savedHome: string | undefined;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "iris-loopback-"));
    // Pairings append to pair-timing.jsonl under IRIS_HOME. Keep those writes out of the live Iris folder.
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root;
    const pairing = {
      pair: (code: string) =>
        code === CODE
          ? { ok: true, sessionId: CODE, fingerprint: CODE }
          : { ok: false, reason: "fingerprint_mismatch" },
    } as unknown as PairingService;
    const control = createControlHandler({
      pairing,
      fingerprint: CODE,
      stateDir: root,
      requireApproval: false,
    });
    relay = await new RelayServer({
      discovery: new MemoryDiscovery(),
      fingerprint: CODE,
      onOpen: control.open,
      onText: control,
      onBinary: control.binary,
    }).start();
  });

  afterEach(async () => {
    await relay.stop();
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(root, { recursive: true, force: true });
  }, 30_000);

  it("keeps the token and the message text off the wire after pairing", async () => {
    const token = await issueDeviceToken(join(root, "devices.json"));
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const frames = inbox(ws);
    const sent: Buffer[] = [];
    await new Promise<void>((resolve) => ws.once("open", () => resolve()));
    await until(() => frames.length >= 1);
    const nonce = (JSON.parse(frames[0]!.toString("utf8")) as { nonce: string }).nonce;
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);

    const proof = Buffer.from(JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }));
    sent.push(proof);
    ws.send(proof.toString("utf8"));
    const key = sessionKeyFor(token, nonce);
    await until(() => opened(frames, key).some((m) => m.type === "paired"));

    const message = sealText(key, JSON.stringify({ type: "prefs", model: MARKER }));
    sent.push(Buffer.from(message));
    ws.send(message);
    await until(() => opened(frames, key).some((m) => m.type === "prefs"));

    const everything = Buffer.concat([...frames, ...sent]).toString("latin1");
    expect(everything).not.toContain(token);
    expect(everything).not.toContain(MARKER);
    ws.close();
  });

  it("closes a socket that sends plain JSON after pairing", async () => {
    const token = await issueDeviceToken(join(root, "devices.json"));
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const frames = inbox(ws);
    const closed = new Promise<number>((resolve) => ws.once("close", (code) => resolve(code)));
    await new Promise<void>((resolve) => ws.once("open", () => resolve()));
    await until(() => frames.length >= 1);
    const nonce = (JSON.parse(frames[0]!.toString("utf8")) as { nonce: string }).nonce;
    ws.send(JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }));
    await until(() => frames.length >= 2);
    ws.send(JSON.stringify({ type: "status" }));
    expect(await closed).toBe(1008);
  });

  it("refuses a frame sealed with the old fingerprint-derived key", async () => {
    const oldKey = new Uint8Array(createHash("sha256").update(`iris-relay:${CODE}`).digest());
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const closed = new Promise<number>((resolve) => ws.once("close", (code) => resolve(code)));
    await new Promise<void>((resolve) => ws.once("open", () => resolve()));
    ws.send(seal(oldKey, new TextEncoder().encode(JSON.stringify({ type: "prefs" }))));
    expect(await closed).toBe(1008);
  });
});
