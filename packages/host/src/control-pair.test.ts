import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { createControlHandler, type ControlDeps } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import { ladderInventory } from "./model-ladder.js";
import type { PairingService } from "./pairing.js";
import { listMediaRecipients } from "./media-recipients.js";
import { mediaKeyId } from "./media-seal.js";
import { finishSpake2Client, startSpake2Client } from "./spake2-pair.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, which here is the live Iris folder. This stub keeps it off that folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

/** A socket that keeps every frame it is sent, text or binary, so a test can check the wire. */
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
  /** Every frame's bytes, as they would appear on the wire. */
  wireText(): string {
    return this.wire
      .map((w) => (typeof w === "string" ? Buffer.from(w, "utf8") : Buffer.from(w)))
      .map((b) => b.toString("latin1"))
      .join("\n");
  }
}

/** Opens each sealed frame the host sent, in order, with the session key. */
function sealedFrames(ws: FakeSocket, key: Uint8Array): Array<Record<string, unknown>> {
  return ws.wire
    .filter((w): w is Uint8Array => w instanceof Uint8Array)
    .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);
}

const CODE = "000000";
const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };

describe("control handler: challenge-response pairing", () => {
  let root: string;
  let devices: string;

  let savedHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-pair-"));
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

  // A snapshot with nothing in it. The real one runs the machine's CLI probes after each pairing, and under load those
  // probes slowed the handshake until the pending window closed the socket before its reply (pair_timeout).
  const quietLegs = (async () => ({
    bestLeg: null,
    legs: [],
    models: [],
    poolModels: [],
    usage: null,
    pickedModel: null,
  })) as unknown as NonNullable<ControlDeps["snapshotLegs"]>;

  function makeHandler(
    opts: Partial<Pick<ControlDeps, "legacyPlainPair" | "snapshotLegs" | "liveLadders">> = {},
  ) {
    const pairing = {
      pair: (code: string) =>
        code === CODE
          ? { ok: true, sessionId: CODE, fingerprint: CODE }
          : { ok: false, reason: "fingerprint_mismatch" },
    } as unknown as PairingService;
    return createControlHandler({
      pairing,
      fingerprint: CODE,
      stateDir: root,
      // These tests are about the pairing protocol. The approval step has its own tests in control-approval.test.ts.
      requireApproval: false,
      snapshotLegs: quietLegs,
      liveLadders: async () => null,
      ...opts,
    });
  }

  function challengeOf(ws: FakeSocket): string {
    const challenge = ws.frames.find((f) => f.type === "challenge");
    expect(challenge).toBeDefined();
    return String(challenge?.nonce);
  }

  it("sends a fresh nonce when a socket opens, and never the token", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    expect(challengeOf(ws)).toMatch(/^[0-9a-f]{32}$/);
    expect(ws.frames).toHaveLength(1);
  });

  it("pairs a stored device by proof, and the token never crosses the wire", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, challengeOf(ws)) }),
    );
    const paired = sealedFrames(ws, sessionKeyFor(token, challengeOf(ws))).find(
      (f) => f.type === "paired",
    );
    expect(paired).toBeDefined();
    expect(paired).not.toHaveProperty("token");
    expect(ws.wireText()).not.toContain(token);
  });

  it("sends the routing plan in the status that follows a pairing", async () => {
    const token = await issueDeviceToken(devices);
    // Stubs keep the test off the network: the legs snapshot and the live AA ladders are both fixed here.
    const models = ladderInventory({
      cursorLeft: 80,
      groups: {},
      claudeOn: true,
      antiOn: false,
      creditsOut: {},
    });
    const legs = (async () => ({
      bestLeg: "claude",
      legs: [],
      models,
      poolModels: [],
      usage: null,
      pickedModel: "claude:sonnet-5.5",
    })) as unknown as NonNullable<ControlDeps["snapshotLegs"]>;
    const handle = makeHandler({ snapshotLegs: legs, liveLadders: async () => null });
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, challengeOf(ws)) }),
    );
    const key = sessionKeyFor(token, challengeOf(ws));
    const statusFrame = () =>
      sealedFrames(ws, key).find((f) => f.type === "status" && f.paired === true);
    await vi.waitFor(() => expect(statusFrame()).toBeDefined(), { timeout: 10_000, interval: 50 });
    const plan = statusFrame()?.ladderPlan as { tiers: Array<{ models: unknown[] }> };
    expect(plan.tiers.some((tier) => tier.models.length > 0)).toBe(true);
  }, 15_000);

  it("refuses a wrong proof, and keeps the socket unpaired", async () => {
    await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: "00".repeat(32) }),
    );
    expect(ws.frames.at(-1)).toMatchObject({ type: "error", reason: "proof_mismatch" });
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "prefs", preset: "x" }));
    expect(ws.frames.at(-1)).toMatchObject({ type: "error", reason: "not_paired" });
  });

  it("refuses a proof replayed from another socket's challenge", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const first = new FakeSocket();
    const second = new FakeSocket();
    handle.open(first as unknown as WebSocket, LAN);
    handle.open(second as unknown as WebSocket, LAN);
    const stolen = proofFor(token, challengeOf(first));
    await handle(second as unknown as WebSocket, JSON.stringify({ type: "pair", proof: stolen }));
    expect(second.frames.at(-1)).toMatchObject({ type: "error", reason: "proof_mismatch" });
  });

  it("refuses code pairing when the request came through a tunnel", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, {
      headers: { "cf-ray": "8a1b2c3d4e5f-SJC" },
      remote: "127.0.0.1",
    });
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: CODE }));
    expect(ws.frames.at(-1)).toMatchObject({ type: "error", reason: "code_needs_lan" });
    expect(ws.frames.some((f) => f.type === "paired")).toBe(false);
  });

  it("pairs by code on the LAN, and only then issues a token", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: CODE }));
    const paired = ws.frames.find((f) => f.type === "paired");
    expect(String(paired?.token)).toMatch(/^[0-9a-f]{32}$/);
  });

  it("stops proofs from one address after five failures", async () => {
    await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, { headers: {}, remote: "10.0.0.9" });
    for (let i = 0; i < 5; i++) {
      await handle(
        ws as unknown as WebSocket,
        JSON.stringify({ type: "pair", proof: "00".repeat(32) }),
      );
    }
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: "00".repeat(32) }),
    );
    expect(ws.frames.at(-1)).toMatchObject({ type: "error", reason: "too_many_attempts" });
  });

  it("seals every message after a proof pairing, and closes a socket that sends plain text", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = challengeOf(ws);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    const key = sessionKeyFor(token, nonce);
    expect(sealedFrames(ws, key).map((m) => m.type)).toContain("paired");
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "prefs", model: "lean" })),
    );
    expect(sealedFrames(ws, key).map((m) => m.type)).toContain("prefs");
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "prefs", model: "plain" }));
    expect(ws.closed).toMatchObject({ code: 1008 });
  }, 45_000);

  it("answers a code pairing in plain JSON, because the phone has no key yet, then seals the rest", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = challengeOf(ws);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: CODE }));
    const paired = ws.frames.find((f) => f.type === "paired");
    const token = String(paired?.token);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(sessionKeyFor(token, nonce), JSON.stringify({ type: "prefs", model: "lean" })),
    );
    expect(sealedFrames(ws, sessionKeyFor(token, nonce)).map((m) => m.type)).toContain("prefs");
  });

  it("closes a socket whose sealed frame does not open", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, challengeOf(ws)) }),
    );
    await handle.binary(ws as unknown as WebSocket, new Uint8Array(64).fill(7));
    expect(ws.closed).toMatchObject({ code: 1008 });
  });

  it("answers an unpaired status with only whether it is paired, never the legs, models or usage", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "status" }));
    const status = ws.frames.find((f) => f.type === "status");
    expect(status).toMatchObject({ paired: false });
    for (const key of ["legs", "models", "usage", "bestLeg", "pickedModel"]) {
      expect(status).not.toHaveProperty(key);
    }
  });

  it("refuses a plaintext token by default, so the token never crosses the wire", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", token }));
    expect(ws.frames.at(-1)).toMatchObject({ type: "error", reason: "legacy_pair_disabled" });
    expect(ws.frames.some((f) => f.type === "paired")).toBe(false);
  });

  it("still accepts a plaintext token when the legacy flag is on, for the one release that needs it", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler({ legacyPlainPair: true });
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    await handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", token }));
    expect(ws.frames.some((f) => f.type === "paired")).toBe(true);
  });
  it("pairs by 6-digit code via SPAKE2+ without sending the code or token in plaintext on the wire", async () => {
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);

    const client = await startSpake2Client(CODE);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair_spake2", shareP: client.sharePHex }),
    );
    const step1 = ws.frames.find((f) => f.type === "pair_spake2");
    expect(step1?.shareV).toBeTypeOf("string");
    expect(step1?.confirmV).toBeTypeOf("string");

    const finished = await finishSpake2Client(
      client,
      String(step1!.shareV),
      String(step1!.confirmV),
    );
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair_spake2", confirmP: finished.confirmPHex }),
    );

    const opened = sealedFrames(ws, finished.sessionKey);
    const pairedFrame = opened.find((f) => f.type === "paired");
    expect(pairedFrame).toBeDefined();
    expect(typeof pairedFrame?.token).toBe("string");

    const wire = ws.wireText();
    expect(wire).not.toContain(String(pairedFrame!.token));
    expect(wire).not.toContain(CODE);
  });

  it("keeps a paired phone's public key for sealed pictures, once; a key of the wrong length is refused", async () => {
    const token = await issueDeviceToken(devices);
    const handle = makeHandler();
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = challengeOf(ws);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    const key = sessionKeyFor(token, nonce);
    const raw = Buffer.alloc(32, 7);
    const publicKey = raw.toString("base64");

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "media_key", publicKey })),
    );
    const saved = sealedFrames(ws, key).filter((f) => f.type === "media_key_saved");
    expect(saved.at(-1)).toMatchObject({ type: "media_key_saved", added: true });
    expect(await listMediaRecipients()).toEqual([{ kid: mediaKeyId(raw), publicKey }]);

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "media_key", publicKey })),
    );
    const again = sealedFrames(ws, key).filter((f) => f.type === "media_key_saved");
    expect(again.at(-1)).toMatchObject({ added: false });
    expect(await listMediaRecipients()).toHaveLength(1);

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(
        key,
        JSON.stringify({ type: "media_key", publicKey: Buffer.alloc(31).toString("base64") }),
      ),
    );
    expect(sealedFrames(ws, key).at(-1)).toMatchObject({ type: "error" });
    expect(await listMediaRecipients()).toHaveLength(1);
  }, 45_000);
});
