import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { createControlHandler, type ControlDeps } from "./control.js";
import { deviceIdOf, listDeviceRecords } from "./devices.js";
import { listMediaRecipients } from "./media-recipients.js";
import { createPairCodeStore, PAIR_CODE_TTL_MS, type PairCodeStore } from "./pair-code.js";
import type { PairingService } from "./pairing.js";
import { APPROVAL_TTL_MS } from "./pending-approvals.js";
import { finishSpake2Client, startSpake2Client } from "./spake2-pair.js";

// The control handler starts Claude Code's permission watch and never stops it. This stub keeps it off the live folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

type Msg = Record<string, unknown>;

/** A socket that keeps every frame it is sent, so a test can read what the host replied. */
class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly wire: Array<string | Uint8Array> = [];
  closed: { code?: number | undefined; reason?: string | undefined } | null = null;
  send(data: string | Uint8Array): void {
    this.wire.push(data);
  }
  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
    this.readyState = 3;
    this.emit("close");
  }
  /** The plain JSON frames, in the order they were sent. */
  get plain(): Msg[] {
    return this.wire
      .filter((w): w is string => typeof w === "string")
      .map((w) => JSON.parse(w) as Msg);
  }
  /** The sealed frames, opened with the session key they were sealed under. */
  sealed(key: Uint8Array): Msg[] {
    return this.wire
      .filter((w): w is Uint8Array => w instanceof Uint8Array)
      .map((w) => JSON.parse(openText(key, w)) as Msg);
  }
}

type Pane = { ws: FakeSocket; key: Uint8Array; token: string };
type Host = ReturnType<typeof makeHandlerFor>;
type Handle = Host["handle"];

const FINGERPRINT = "692817";
const PC = { headers: { host: "127.0.0.1:7842" }, remote: "127.0.0.1" };
const phoneAt = (n: number) => ({
  headers: { host: "192.168.1.20:7842" },
  remote: `192.168.1.${50 + n}`,
});
const LABEL = "Android 17 · CPH2655";
const KEY = Buffer.alloc(32, 7).toString("base64");

function codesInOrder(...codes: string[]): () => string {
  let next = 0;
  return () => codes[Math.min(next++, codes.length - 1)] as string;
}

const lastOf = (msgs: Msg[], type: string): Msg | undefined =>
  msgs.filter((m) => m.type === type).at(-1);

function makeHandlerFor(root: string, opts: { now?: () => number } = {}) {
  const pairCodes: PairCodeStore = createPairCodeStore({
    ...(opts.now ? { now: opts.now } : {}),
    random: codesInOrder("000000", "111111", "222222", "333333", "444444"),
  });
  const pairing = {
    pair: () => ({ ok: true, sessionId: FINGERPRINT, fingerprint: FINGERPRINT }),
  } as unknown as PairingService;
  // The legs and ladders are stubbed, as in control-pair.test.ts, so no real probe or request runs during a test.
  const legs = (async () => ({
    bestLeg: "claude",
    legs: [],
    models: [],
    poolModels: [],
    usage: null,
    pickedModel: "claude:sonnet-5.5",
  })) as unknown as NonNullable<ControlDeps["snapshotLegs"]>;
  const handle = createControlHandler({
    pairing,
    fingerprint: FINGERPRINT,
    stateDir: root,
    pairCodes,
    requireApproval: true,
    snapshotLegs: legs,
    liveLadders: async () => null,
  });
  return { handle, pairCodes };
}

describe("device approval, pairing codes and device management", () => {
  let root: string;
  let devices: string;
  let savedHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-approval-"));
    devices = join(root, "devices.json");
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(root, { recursive: true, force: true });
  });

  const makeHandler = (opts: { now?: () => number } = {}) => makeHandlerFor(root, opts);

  function connect(handle: Handle, info: typeof PC): FakeSocket {
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, info);
    return ws;
  }

  async function say(handle: Handle, ws: FakeSocket, msg: Msg): Promise<void> {
    await handle(ws as unknown as WebSocket, JSON.stringify(msg));
  }

  /** Sends a request over a sealed socket, as the phone and the PC pane do once they are paired. */
  async function sayAs(handle: Handle, ws: FakeSocket, key: Uint8Array, msg: Msg): Promise<void> {
    await handle.binary(ws as unknown as WebSocket, sealText(key, JSON.stringify(msg)));
  }

  function nonceOf(ws: FakeSocket): string {
    return String(lastOf(ws.plain, "challenge")?.nonce);
  }

  /** Every message a socket was sent: the plain frames, and the sealed ones when a key is given. */
  function messages(ws: FakeSocket, key?: Uint8Array): Msg[] {
    return key ? [...ws.plain, ...ws.sealed(key)] : ws.plain;
  }

  /** Pairs the PC's own pane by code. It needs no approval, and its replies are sealed from then on. */
  async function pcPane(handle: Handle, pairCodes: PairCodeStore): Promise<Pane> {
    const ws = connect(handle, PC);
    await say(handle, ws, { type: "pair", code: pairCodes.current().value, label: "PC pane" });
    const token = String(lastOf(ws.plain, "paired")?.token);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    return { ws, key: sessionKeyFor(token, nonceOf(ws)), token };
  }

  /** Sends a request from the PC pane, and returns every message the pane has been sent so far. */
  async function askPc(handle: Handle, pc: Pane, msg: Msg): Promise<Msg[]> {
    await sayAs(handle, pc.ws, pc.key, msg);
    return messages(pc.ws, pc.key);
  }

  /** A phone on the home network gives a code. The host holds its request for the PC's decision. */
  async function phoneAsks(
    handle: Handle,
    code: string,
    n = 0,
    label = LABEL,
  ): Promise<FakeSocket> {
    const ws = connect(handle, phoneAt(n));
    await say(handle, ws, { type: "pair", code, label });
    return ws;
  }

  async function firstPendingId(handle: Handle, pc: Pane): Promise<string> {
    const list = lastOf(await askPc(handle, pc, { type: "devices_list" }), "devices");
    const pending = (list?.pending ?? []) as Array<{ id: string }>;
    expect(pending).toHaveLength(1);
    return String(pending[0]?.id);
  }

  async function decide(handle: Handle, pc: Pane, id: string, allow: boolean): Promise<void> {
    await askPc(handle, pc, { type: "pair_decide", id, allow });
  }

  /** Waits until the host has paired the phone, and returns the token it was given and the phone's key. */
  async function waitPaired(phone: FakeSocket): Promise<{ token: string; key: Uint8Array }> {
    await vi.waitFor(() => expect(lastOf(phone.plain, "paired")).toBeDefined());
    const token = String(lastOf(phone.plain, "paired")?.token);
    return { token, key: sessionKeyFor(token, nonceOf(phone)) };
  }

  /** A phone that the PC has allowed, with its token and the key its later replies are sealed under. */
  async function approvedPhone(handle: Handle, pairCodes: PairCodeStore, pc: Pane, n = 0) {
    const phone = await phoneAsks(handle, pairCodes.current().value, n);
    await decide(handle, pc, await firstPendingId(handle, pc), true);
    const { token, key } = await waitPaired(phone);
    return { ws: phone, token, key };
  }

  it("holds a new phone's request for the PC, and gives it no token until the PC allows it", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = await phoneAsks(handle, pairCodes.current().value);
    expect(lastOf(phone.plain, "pair_pending")).toMatchObject({
      type: "pair_pending",
      waitMs: APPROVAL_TTL_MS,
    });
    expect(lastOf(phone.plain, "paired")).toBeUndefined();
    const list = lastOf(await askPc(handle, pc, { type: "devices_list" }), "devices");
    expect(list?.pending).toEqual([expect.objectContaining({ label: LABEL })]);
    const before = await listDeviceRecords(devices);
    expect(before.map((d) => d.label)).not.toContain(LABEL);
    await decide(handle, pc, String((list?.pending as Array<{ id: string }>)[0]?.id), true);
    const { token } = await waitPaired(phone);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect((await listDeviceRecords(devices)).map((d) => d.label)).toContain(LABEL);
  });

  it("pairs a PC pane by code without asking, and does not spend the code", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    expect(lastOf(pc.ws.plain, "pair_pending")).toBeUndefined();
    expect(pairCodes.check("000000")).toBe("ok");
  });

  it("denying a request ends the phone's attempt with pair_denied, and adds no device", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const before = (await listDeviceRecords(devices)).length;
    const phone = await phoneAsks(handle, pairCodes.current().value);
    await decide(handle, pc, await firstPendingId(handle, pc), false);
    await vi.waitFor(() => expect(phone.closed).not.toBeNull());
    expect(lastOf(phone.plain, "error")).toMatchObject({ reason: "pair_denied" });
    expect(lastOf(phone.plain, "paired")).toBeUndefined();
    expect((await listDeviceRecords(devices)).length).toBe(before);
  });

  it("closes a request nobody decides after the approval window, and clears it from the PC's list", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    vi.useFakeTimers();
    const phone = await phoneAsks(handle, pairCodes.current().value);
    await vi.advanceTimersByTimeAsync(APPROVAL_TTL_MS);
    expect(lastOf(phone.plain, "error")).toMatchObject({ reason: "pair_timeout" });
    expect(phone.closed).not.toBeNull();
    const list = lastOf(await askPc(handle, pc, { type: "devices_list" }), "devices");
    expect(list?.pending).toEqual([]);
  });

  it("drops a waiting request when the phone goes away", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = await phoneAsks(handle, pairCodes.current().value);
    phone.close();
    const list = lastOf(await askPc(handle, pc, { type: "devices_list" }), "devices");
    expect(list?.pending).toEqual([]);
  });

  it("refuses a code that a waiting request already spent, as used", async () => {
    const { handle, pairCodes } = makeHandler();
    const code = pairCodes.current().value;
    const first = await phoneAsks(handle, code, 0);
    const second = await phoneAsks(handle, code, 1);
    expect(lastOf(first.plain, "pair_pending")).toBeDefined();
    expect(lastOf(second.plain, "error")).toMatchObject({ reason: "code_used" });
  });

  it("refuses a code from before its window as expired", async () => {
    let t = 1_700_000_000_000;
    const { handle, pairCodes } = makeHandler({ now: () => t });
    const old = pairCodes.current().value;
    t += PAIR_CODE_TTL_MS;
    const phone = await phoneAsks(handle, old);
    expect(lastOf(phone.plain, "error")).toMatchObject({ reason: "code_expired" });
  });

  it("refuses a code that is not the one shown, as a mismatch", async () => {
    const { handle } = makeHandler();
    const phone = await phoneAsks(handle, "999999");
    expect(lastOf(phone.plain, "error")).toMatchObject({ reason: "fingerprint_mismatch" });
  });

  it("refuses a code the PC has replaced, as replaced", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const old = pairCodes.current().value;
    const reply = await askPc(handle, pc, { type: "pair_code_new" });
    const fresh = (lastOf(reply, "pair_code")?.code as { value: string }).value;
    expect(fresh).not.toBe(old);
    const phone = await phoneAsks(handle, old);
    expect(lastOf(phone.plain, "error")).toMatchObject({ reason: "code_replaced" });
  });

  it("does not let a phone on the home network read or change devices", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = await approvedPhone(handle, pairCodes, pc);
    for (const msg of [
      { type: "devices_list" },
      { type: "pair_code_new" },
      { type: "pair_decide", id: "x", allow: true },
      { type: "device_remove", id: "x" },
    ]) {
      await sayAs(handle, phone.ws, phone.key, msg);
    }
    const refusals = messages(phone.ws, phone.key).filter(
      (m) => m.type === "error" && m.reason === "pc_only",
    );
    expect(refusals).toHaveLength(4);
  });

  it("lists each device by id and label, with the live code, and never a token", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = await approvedPhone(handle, pairCodes, pc);
    const list = lastOf(await askPc(handle, pc, { type: "devices_list" }), "devices");
    const ids = ((list?.devices ?? []) as Array<{ id: string }>).map((d) => d.id);
    expect(ids).toContain(deviceIdOf(phone.token));
    expect(JSON.stringify(list)).not.toContain(phone.token);
    expect(JSON.stringify(list)).not.toContain(pc.token);
    expect((list?.code as { value: string }).value).toMatch(/^\d{6}$/);
  });

  it("removing a device closes its connection, deletes its record, and its token no longer pairs", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = await approvedPhone(handle, pairCodes, pc);
    const id = deviceIdOf(phone.token);
    const reply = await askPc(handle, pc, { type: "device_remove", id });
    expect(lastOf(reply, "device_removed")).toMatchObject({ ok: true, closed: 1 });
    await vi.waitFor(() => expect(phone.ws.closed).not.toBeNull());
    expect((await listDeviceRecords(devices)).map((d) => d.id)).not.toContain(id);
    const again = connect(handle, phoneAt(0));
    await say(handle, again, { type: "pair", proof: proofFor(phone.token, nonceOf(again)) });
    expect(lastOf(again.plain, "error")).toMatchObject({ reason: "proof_mismatch" });
  });

  it("removes a device's picture key along with the device", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = await approvedPhone(handle, pairCodes, pc);
    await sayAs(handle, phone.ws, phone.key, { type: "media_key", publicKey: KEY });
    await vi.waitFor(() =>
      expect(lastOf(messages(phone.ws, phone.key), "media_key_saved")).toBeDefined(),
    );
    expect(await listMediaRecipients()).toHaveLength(1);
    await askPc(handle, pc, { type: "device_remove", id: deviceIdOf(phone.token) });
    expect(await listMediaRecipients()).toHaveLength(0);
  });

  it("holds a SPAKE2 pairing for the PC too, and seals its token under the SPAKE2 key", async () => {
    const { handle, pairCodes } = makeHandler();
    const pc = await pcPane(handle, pairCodes);
    const phone = connect(handle, phoneAt(2));
    const client = await startSpake2Client(pairCodes.current().value);
    await say(handle, phone, { type: "pair_spake2", shareP: client.sharePHex });
    const offer = lastOf(phone.plain, "pair_spake2") as Msg;
    const finished = await finishSpake2Client(client, String(offer.shareV), String(offer.confirmV));
    await say(handle, phone, { type: "pair_spake2", confirmP: finished.confirmPHex });
    expect(lastOf(phone.plain, "pair_pending")).toBeDefined();
    await decide(handle, pc, await firstPendingId(handle, pc), true);
    await vi.waitFor(() =>
      expect(lastOf(messages(phone, finished.sessionKey), "paired")).toBeDefined(),
    );
    const token = String(lastOf(messages(phone, finished.sessionKey), "paired")?.token);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
  });
});
