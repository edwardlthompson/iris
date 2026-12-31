import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { createControlHandler } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";
import type { RemoteStatus } from "./remote-access.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, which here is the live Iris folder. This stub keeps it off that folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

/** A socket that keeps every frame it is sent, so a test can read the replies. */
class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly wire: Array<string | Uint8Array> = [];
  closed: { code: number | undefined; reason: string | undefined } | null = null;
  send(data: string | Uint8Array): void {
    this.wire.push(data);
  }
  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
    this.readyState = 3;
  }
  /** The plain JSON text frames, in order. */
  get frames(): Array<Record<string, unknown>> {
    return this.wire
      .filter((w): w is string => typeof w === "string")
      .map((w) => JSON.parse(w) as Record<string, unknown>);
  }
}

/** Opens each sealed frame the host sent, in order, with the session key. */
function sealedFrames(ws: FakeSocket, key: Uint8Array): Array<Record<string, unknown>> {
  return ws.wire
    .filter((w): w is Uint8Array => w instanceof Uint8Array)
    .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);
}

const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };
const FINGERPRINT = "000000";
const OFF: RemoteStatus = { enabled: false, state: "off", url: null, awake: false, detail: null };

/** A stand-in for the gist publisher: it reports the gist id and counts each republication. */
function fakePublisher(gist: string | null) {
  return { gistId: () => gist, refresh: vi.fn(async () => null) };
}

/** A stand-in for the remote-access module: it keeps a status and records each switch the phone sends. */
function fakeRemote() {
  let status: RemoteStatus = { ...OFF };
  const set = vi.fn((enabled: boolean): RemoteStatus => {
    status = enabled ? { ...OFF, enabled: true, state: "starting", awake: true } : { ...OFF };
    return status;
  });
  return { status: () => status, set };
}

describe("control handler: the remote access switch (Sprint 26, row 20)", () => {
  let root: string;
  let devices: string;

  let savedHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-remote-ctl-"));
    devices = join(root, "devices.json");
    // Pairings append to pair-timing.jsonl under IRIS_HOME. Keep those writes out of the live Iris folder.
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root;
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(root, { recursive: true, force: true });
  });

  function makeHandler(
    remote?: ReturnType<typeof fakeRemote>,
    publisher?: ReturnType<typeof fakePublisher>,
  ) {
    const pairing = {
      pair: (code: string) =>
        code === FINGERPRINT
          ? { ok: true, sessionId: FINGERPRINT, fingerprint: FINGERPRINT }
          : { ok: false, reason: "fingerprint_mismatch" },
    } as unknown as PairingService;
    return createControlHandler({
      pairing,
      fingerprint: FINGERPRINT,
      stateDir: root,
      ...(remote ? { remoteAccess: remote } : {}),
      ...(publisher ? { remotePublisher: publisher } : {}),
      requireApproval: false,
    });
  }

  /** Pairs a phone by proof and returns its socket with the session key that seals its frames. */
  async function pairedPhone(handle: ReturnType<typeof makeHandler>) {
    const token = await issueDeviceToken(devices);
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = String(ws.frames.find((f) => f.type === "challenge")?.nonce);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    return { ws, key: sessionKeyFor(token, nonce) };
  }

  it("refuses the switch before the phone has paired, and changes nothing", async () => {
    const remote = fakeRemote();
    const handle = makeHandler(remote);
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "remote_access", enabled: true }),
    );
    expect(ws.frames).toContainEqual({ type: "error", reason: "not_paired" });
    expect(remote.set).not.toHaveBeenCalled();
  });

  it("turns remote access on for a paired phone over the sealed channel, and answers with the status", async () => {
    const remote = fakeRemote();
    const handle = makeHandler(remote);
    const { ws, key } = await pairedPhone(handle);
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "remote_access", enabled: true })),
    );
    expect(remote.set).toHaveBeenCalledWith(true);
    expect(sealedFrames(ws, key)).toContainEqual(
      expect.objectContaining({ type: "remote_access", enabled: true, state: "starting" }),
    );
  });

  it("treats anything but a true value as off", async () => {
    const remote = fakeRemote();
    const handle = makeHandler(remote);
    const { ws, key } = await pairedPhone(handle);
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "remote_access", enabled: "yes" })),
    );
    expect(remote.set).toHaveBeenCalledWith(false);
  });

  it("carries the remote-access status in the paired reply, so Settings shows it at once", async () => {
    const remote = fakeRemote();
    const handle = makeHandler(remote);
    const token = await issueDeviceToken(devices);
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = String(ws.frames.find((f) => f.type === "challenge")?.nonce);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    const paired = sealedFrames(ws, sessionKeyFor(token, nonce)).find((f) => f.type === "paired");
    expect(paired).toMatchObject({ remoteAccess: OFF });
  });

  it("tells the phone which gist holds its address, and republishes the address when a phone pairs", async () => {
    const publisher = fakePublisher("gist123");
    const handle = makeHandler(fakeRemote(), publisher);
    const token = await issueDeviceToken(devices);
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = String(ws.frames.find((f) => f.type === "challenge")?.nonce);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    const paired = sealedFrames(ws, sessionKeyFor(token, nonce)).find((f) => f.type === "paired");
    expect(paired).toMatchObject({ remote: { gist: "gist123" } });
    expect(publisher.refresh).toHaveBeenCalledTimes(1);
  });

  it("answers that remote access is not offered when the host was started without it", async () => {
    const handle = makeHandler();
    const { ws, key } = await pairedPhone(handle);
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "remote_access", enabled: true })),
    );
    expect(sealedFrames(ws, key)).toContainEqual({
      type: "error",
      reason: "remote_access_unavailable",
    });
  });
});
