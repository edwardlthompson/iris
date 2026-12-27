import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { clearProviderHolds } from "./bot-provider-holds.js";
import { readBotThread } from "./bot-threads.js";
import { saveBot } from "./bots-schedules.js";
import { createControlHandler, type ControlDeps } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import type { PairingService } from "./pairing.js";
import { runPoolTurn } from "./pool-runtime.js";
import { askVeniceDirect } from "./venice-direct.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, and this file removes that folder after each test. This stub keeps the watch from running.
// The subscription and Ollama fallbacks would probe this computer's real tools. Tests answer "no" here.
vi.mock("./bot-fallback-legs.js", () => ({
  askCliLegs: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askLlamacppDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
}));
// The ladder's command-line legs would run this computer's real CLIs (Cursor, Grok). Tests answer "no" here.
vi.mock("./bot-cli-fallback.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-cli-fallback.js")>()),
  tryBotCliFallback: vi.fn(async () => null),
}));

vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

// The pool is out of tokens in these tests, so every pool call is a stub. Venice is a stub too: nothing reaches the network.
vi.mock("./pool-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pool-runtime.js")>()),
  probePoolStatus: vi.fn(async () => ({ models: [] })),
  runPoolTurn: vi.fn(),
}));
vi.mock("./venice-direct.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-direct.js")>()),
  askVeniceDirect: vi.fn(),
}));

const CODE = "000000";
const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };
const VENICE_MODEL = "venice/openai-gpt-4o-mini-2024-07-18";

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

/** The text of the reply to a slash command, from the sealed prompt_result frame. */
function slashReply(ws: FakeSocket, key: Uint8Array): string {
  const frame = sealedFrames(ws, key).find((f) => f.type === "prompt_result");
  return String(frame?.text ?? "");
}

describe("bot_run falls back to Venice when the LiteLLM pool cannot answer", () => {
  let root: string;
  let savedHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-bot-fallback-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root; // bots and their threads are stored under IRIS_HOME
    vi.mocked(runPoolTurn).mockReset();
    vi.mocked(askVeniceDirect).mockReset();
    clearProviderHolds(); // a spent Venice in one test must not hide the Venice fallback in the next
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

  /** Sends one sealed bot_run from a paired phone and waits for the host to finish the turn. */
  async function runBot(botId: string, text: string): Promise<void> {
    const { handle, ws, key } = await pairedSocket();
    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "bot_run", id: botId, text })),
    );
  }

  /** The newest entry in the bot's thread, which is the reply to the run. */
  function lastReply(botId: string) {
    return readBotThread(botId).slice(-1)[0];
  }

  it("answers from Venice, and says why, when the pool is out of tokens", async () => {
    vi.mocked(runPoolTurn).mockRejectedValue(new Error("Monthly pool cap reached"));
    vi.mocked(askVeniceDirect).mockResolvedValue({
      ok: true,
      text: "Hello from Venice",
      model: VENICE_MODEL,
    });
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief." });

    await runBot(bot.id, "Hi");

    expect(askVeniceDirect).toHaveBeenCalledTimes(1);
    const reply = lastReply(bot.id);
    expect(reply).toMatchObject({
      role: "bot",
      text: "Hello from Venice",
      model: VENICE_MODEL,
      ok: true,
    });
    expect(reply?.why).toContain("Venice answered directly");
    expect(reply?.why).toContain("Monthly pool cap reached");
  });

  it("keeps the pool's answer, and does not call Venice, when the pool can answer", async () => {
    vi.mocked(runPoolTurn).mockResolvedValue({
      text: "Pool answer",
      model: "pool:venice/openai-gpt-4o-mini-2024-07-18",
      steps: [],
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
      stopReason: "stop",
    } as unknown as Awaited<ReturnType<typeof runPoolTurn>>);
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief." });

    await runBot(bot.id, "Hi");

    expect(askVeniceDirect).not.toHaveBeenCalled();
    expect(lastReply(bot.id)).toMatchObject({ role: "bot", text: "Pool answer", ok: true });
  });

  it("reports both failures when Venice cannot answer either", async () => {
    vi.mocked(runPoolTurn).mockRejectedValue(new Error("LiteLLM 402 budget exhausted"));
    vi.mocked(askVeniceDirect).mockResolvedValue({
      ok: false,
      error: "Venice HTTP 402: no balance",
    });
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief." });

    await runBot(bot.id, "Hi");

    const reply = lastReply(bot.id);
    expect(reply).toMatchObject({ role: "bot", ok: false });
    expect(reply?.text).toContain("LiteLLM 402 budget exhausted");
    expect(reply?.text).toContain("Venice could not answer either: Venice HTTP 402: no balance");
  });

  it("answers a /bot run from Venice when the pool is out of tokens", async () => {
    vi.mocked(runPoolTurn).mockRejectedValue(new Error("Monthly pool cap reached"));
    vi.mocked(askVeniceDirect).mockResolvedValue({
      ok: true,
      text: "Hello from Venice",
      model: VENICE_MODEL,
    });
    saveBot({ name: "Helper", systemPrompt: "Be brief." });
    const { handle, ws, key } = await pairedSocket();

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "prompt", text: "/bot run Helper | Hi" })),
    );

    const text = slashReply(ws, key);
    expect(askVeniceDirect).toHaveBeenCalledTimes(1);
    expect(text).toContain("Hello from Venice");
    expect(text).toContain("Venice answered directly");
    expect(text).toContain("Monthly pool cap reached");
  });

  it("reports both failures for a /bot run when Venice cannot answer either", async () => {
    vi.mocked(runPoolTurn).mockRejectedValue(new Error("LiteLLM 402 budget exhausted"));
    vi.mocked(askVeniceDirect).mockResolvedValue({
      ok: false,
      error: "Venice HTTP 402: no balance",
    });
    saveBot({ name: "Helper", systemPrompt: "Be brief." });
    const { handle, ws, key } = await pairedSocket();

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "prompt", text: "/bot run Helper | Hi" })),
    );

    const text = slashReply(ws, key);
    expect(text).toContain("LiteLLM 402 budget exhausted");
    expect(text).toContain("Venice could not answer either: Venice HTTP 402: no balance");
  });
});
