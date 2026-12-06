import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { readBotThread } from "./bot-threads.js";
import { saveBot } from "./bots-schedules.js";
import { createControlHandler, type ControlDeps } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";
import { runPoolTurn } from "./pool-runtime.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, and this file removes that folder after each test. This stub keeps the watch from running.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

// The pool is a stub here: each model call streams its deltas through the callbacks the bot turn passes in.
vi.mock("./pool-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pool-runtime.js")>()),
  probePoolStatus: vi.fn(async () => ({ models: [] })),
  runPoolTurn: vi.fn(),
}));

const CODE = "000000";
const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };

/** A socket that keeps every frame the host sends it. */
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

/** Opens each sealed frame the host sent, in order, with the session key. */
function sealedFrames(ws: FakeSocket, key: Uint8Array): Array<Record<string, unknown>> {
  return ws.wire
    .filter((w): w is Uint8Array => w instanceof Uint8Array)
    .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);
}

describe("a bot reply is shown while it is being written", () => {
  let root = "";
  let savedHome: string | undefined;
  let release: () => void = () => {};

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-bot-stream-control-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root; // bots and their threads are stored under IRIS_HOME
    vi.mocked(runPoolTurn).mockReset();
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(root, { recursive: true, force: true });
  });

  /** Opens a socket and pairs it with a fresh device token, as the phone does. */
  async function pairedSocket() {
    const token = await issueDeviceToken(join(root, "devices.json"));
    const pairing = {
      pair: (code: string) =>
        code === CODE
          ? { ok: true, sessionId: CODE, fingerprint: CODE }
          : { ok: false, reason: "fingerprint_mismatch" },
    } as unknown as PairingService;
    const snapshotLegs = (async () => ({
      bestLeg: null,
      legs: [],
      models: [],
      poolModels: [],
      usage: null,
      pickedModel: "",
    })) as unknown as NonNullable<ControlDeps["snapshotLegs"]>;
    const handle = createControlHandler({
      pairing,
      fingerprint: CODE,
      stateDir: root,
      snapshotLegs,
      liveLadders: async () => null,
    });
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = String((JSON.parse(String(ws.wire[0])) as { nonce: string }).nonce);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    return { handle, ws, key: sessionKeyFor(token, nonce) };
  }

  it("the thread shows the reply so far before the turn ends, then the saved reply", async () => {
    vi.mocked(runPoolTurn).mockImplementation(async (_prompt, _model, opts) => {
      opts?.onModelCall?.();
      opts?.onEvent?.({ kind: "thought", part: "thinking", text: "Working it out." });
      opts?.onEvent?.({ kind: "thought", part: "text", text: "Hel" });
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      opts?.onEvent?.({ kind: "thought", part: "text", text: "lo" });
      return {
        text: "Hello",
        model: "pool:venice/stream-test",
        steps: [],
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
        stopReason: "stop",
      } as unknown as Awaited<ReturnType<typeof runPoolTurn>>;
    });
    const bot = saveBot({ name: "Streamer", systemPrompt: "Be brief." });
    const { handle, ws, key } = await pairedSocket();

    const running = handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "bot_run", id: bot.id, text: "Hi" })),
    );
    // vi.waitFor defaults to 1 second, which a loaded run can miss before the first chunk is shown.
    await vi.waitFor(
      () => {
        const last = sealedFrames(ws, key)
          .filter((f) => f.type === "bot_live")
          .at(-1);
        expect((last?.live as { text?: string } | null | undefined)?.text).toBe("Hel");
      },
      { timeout: 15_000 },
    );

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "bot_thread", id: bot.id })),
    );
    const shown = sealedFrames(ws, key)
      .filter((f) => f.type === "bot_thread")
      .at(-1);
    expect(shown?.live).toMatchObject({ phase: "writing", text: "Hel" });
    expect((shown?.entries as Array<{ role: string }>).map((e) => e.role)).toEqual(["user"]);

    release();
    await running;
    const frames = sealedFrames(ws, key);
    expect(frames.filter((f) => f.type === "bot_live").at(-1)).toMatchObject({ live: null });
    // Live frames never ask for a notification or a spoken reply: only the saved reply does.
    expect(frames.filter((f) => f.type === "bot_live").every((f) => !("speak" in f))).toBe(true);
    expect(readBotThread(bot.id).at(-1)).toMatchObject({ role: "bot", text: "Hello", ok: true });
  }, 60_000); // The live wait above can take up to 15 seconds on a loaded run.
});
