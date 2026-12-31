import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { createControlHandler, type ControlDeps } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";
import { LIVE_RUN_WINDOW_MS } from "./live-runs.js";
import { repoTurnEnded, repoTurnStarted } from "./repo-turns.js";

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
}

const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };
const CODE = "000000";

describe("host_restart control message", () => {
  let root: string;
  let devices: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-control-restart-"));
    devices = join(root, "devices.json");
  });

  afterEach(() => {
    repoTurnEnded("C:/restart-test-repo");
    rmSync(root, { recursive: true, force: true });
  });

  function makeHandler(hostRestart?: ControlDeps["hostRestart"]) {
    const pairing = {
      pair: () => ({ ok: true, sessionId: CODE, fingerprint: CODE }),
    } as unknown as PairingService;
    return createControlHandler({
      pairing,
      fingerprint: CODE,
      stateDir: root,
      ...(hostRestart ? { hostRestart } : {}),
      requireApproval: false,
    });
  }

  /** Opens a socket and pairs it by proof. Returns the socket, and the key that seals its frames. */
  async function pairedSocket(handle: ReturnType<typeof makeHandler>) {
    const token = await issueDeviceToken(devices);
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const challenge = ws.wire.find((w): w is string => typeof w === "string");
    const nonce = String((JSON.parse(challenge ?? "{}") as { nonce?: string }).nonce);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    return { ws, key: sessionKeyFor(token, nonce) };
  }

  /** Sends a sealed message and returns the replies the host sealed back, decoded. */
  async function ask(
    handle: ReturnType<typeof makeHandler>,
    ws: FakeSocket,
    key: Uint8Array,
    msg: Record<string, unknown>,
  ) {
    const before = ws.wire.length;
    await handle.binary(ws as unknown as WebSocket, sealText(key, JSON.stringify(msg)));
    return ws.wire
      .slice(before)
      .filter((w): w is Uint8Array => w instanceof Uint8Array)
      .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);
  }

  it("is refused as not offered when the host has no restart hook", async () => {
    const handle = makeHandler();
    const { ws, key } = await pairedSocket(handle);
    const replies = await ask(handle, ws, key, { type: "host_restart" });
    expect(replies).toEqual([
      expect.objectContaining({ type: "host_restart_result", ok: false, reason: "not_offered" }),
    ]);
  });

  it("replies ok and then runs the restart hook", async () => {
    const hostRestart = vi.fn();
    const handle = makeHandler(hostRestart);
    const { ws, key } = await pairedSocket(handle);
    const replies = await ask(handle, ws, key, { type: "host_restart" });
    expect(replies).toEqual([expect.objectContaining({ type: "host_restart_result", ok: true })]);
    expect(hostRestart).toHaveBeenCalledTimes(1);
  });

  it("refuses while a turn runs, and restarts only when the phone forces it", async () => {
    const hostRestart = vi.fn();
    const handle = makeHandler(hostRestart);
    const { ws, key } = await pairedSocket(handle);
    repoTurnStarted("C:/restart-test-repo");

    const refused = await ask(handle, ws, key, { type: "host_restart" });
    expect(refused).toEqual([
      expect.objectContaining({ type: "host_restart_result", ok: false, reason: "turn_running" }),
    ]);
    expect(hostRestart).not.toHaveBeenCalled();

    const forced = await ask(handle, ws, key, { type: "host_restart", force: true });
    expect(forced).toEqual([expect.objectContaining({ type: "host_restart_result", ok: true })]);
    expect(hostRestart).toHaveBeenCalledTimes(1);
  });

  describe("while a run stream is live (R-01)", () => {
    const savedStreamDir = process.env.IRIS_STREAM_DIR;
    let streams: string;

    beforeEach(() => {
      streams = join(root, "stream");
      mkdirSync(streams, { recursive: true });
      process.env.IRIS_STREAM_DIR = streams;
    });

    afterEach(() => {
      if (savedStreamDir === undefined) delete process.env.IRIS_STREAM_DIR;
      else process.env.IRIS_STREAM_DIR = savedStreamDir;
    });

    const event = (kind: string) => JSON.stringify({ kind, at: Date.now() });

    it("refuses a restart while another process is still writing a run, though no turn runs here", async () => {
      writeFileSync(join(streams, "run-live.jsonl"), `${event("start")}\n${event("thought")}\n`);
      const hostRestart = vi.fn();
      const handle = makeHandler(hostRestart);
      const { ws, key } = await pairedSocket(handle);

      const refused = await ask(handle, ws, key, { type: "host_restart" });
      expect(refused).toEqual([
        expect.objectContaining({ type: "host_restart_result", ok: false, reason: "turn_running" }),
      ]);
      expect(hostRestart).not.toHaveBeenCalled();

      const forced = await ask(handle, ws, key, { type: "host_restart", force: true });
      expect(forced).toEqual([expect.objectContaining({ type: "host_restart_result", ok: true })]);
      expect(hostRestart).toHaveBeenCalledTimes(1);
    });

    it("does not refuse a restart for a run whose stream has ended", async () => {
      writeFileSync(join(streams, "run-done.jsonl"), `${event("start")}\n${event("end")}\n`);
      const hostRestart = vi.fn();
      const handle = makeHandler(hostRestart);
      const { ws, key } = await pairedSocket(handle);

      const replies = await ask(handle, ws, key, { type: "host_restart" });
      expect(replies).toEqual([expect.objectContaining({ type: "host_restart_result", ok: true })]);
      expect(hostRestart).toHaveBeenCalledTimes(1);
    });

    it("does not refuse a restart for a stream not written within the live window", async () => {
      const file = join(streams, "run-stale.jsonl");
      writeFileSync(file, `${event("start")}\n${event("thought")}\n`);
      const old = new Date(Date.now() - LIVE_RUN_WINDOW_MS - 60_000);
      utimesSync(file, old, old);
      const hostRestart = vi.fn();
      const handle = makeHandler(hostRestart);
      const { ws, key } = await pairedSocket(handle);

      const replies = await ask(handle, ws, key, { type: "host_restart" });
      expect(replies).toEqual([expect.objectContaining({ type: "host_restart_result", ok: true })]);
      expect(hostRestart).toHaveBeenCalledTimes(1);
    });
  });
});
