import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { readBotThread } from "./bot-threads.js";
import { runBotToolCall } from "./bot-peer-tools.js";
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

// Bots run through a stub pool. The stub asks another bot, or makes a document, the way a model would.
vi.mock("./pool-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pool-runtime.js")>()),
  probePoolStatus: vi.fn(async () => ({ models: [] })),
  runPoolTurn: vi.fn(),
}));
vi.mock("./venice-direct.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-direct.js")>()),
  askVeniceDirect: vi.fn(async () => ({ ok: false, error: "not used here" })),
}));

const CODE = "000000";
const LAN = { headers: { host: "192.168.1.20:7842" }, remote: "192.168.1.50" };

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

function sealedFrames(ws: FakeSocket, key: Uint8Array): Array<Record<string, unknown>> {
  return ws.wire
    .filter((w): w is Uint8Array => w instanceof Uint8Array)
    .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);
}

function poolAnswer(text: string) {
  return {
    text,
    model: "pool:stub",
    stopReason: "end_turn",
    steps: [],
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
  } as unknown as Awaited<ReturnType<typeof runPoolTurn>>;
}

describe("bots asking each other and making documents", { timeout: 30_000 }, () => {
  let root: string;
  let savedHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-bot-peers-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = root;
    vi.mocked(runPoolTurn).mockReset();
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(root, { recursive: true, force: true });
  });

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

  /** Pairs one more phone with the same host, so two phones are open at once. */
  async function pairAnother(handle: ReturnType<typeof createControlHandler>) {
    const token = await issueDeviceToken(join(root, "devices.json"));
    const ws = new FakeSocket();
    handle.open(ws as unknown as WebSocket, LAN);
    const nonce = String((JSON.parse(String(ws.wire[0])) as { nonce: string }).nonce);
    await handle(
      ws as unknown as WebSocket,
      JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
    );
    return { ws, key: sessionKeyFor(token, nonce) };
  }

  /** Waits for a frame of this type to reach the socket. A bot's step waits on the phone, so this polls briefly. */
  async function frameOf(ws: FakeSocket, key: Uint8Array, type: string) {
    for (let i = 0; i < 400; i += 1) {
      const frame = sealedFrames(ws, key).find((f) => f.type === type);
      if (frame) return frame;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`no ${type} frame arrived`);
  }

  it("records a peer's answer in the thread the user is reading, before the bot's reply", async () => {
    const analyst = saveBot({ name: "Analyst", systemPrompt: "Analyse." });
    saveBot({ name: "Expert", systemPrompt: "Know the maths." });
    vi.mocked(runPoolTurn).mockImplementation(async (prompt, _model, opts) => {
      if (prompt.includes("asks you:")) return poolAnswer("Four");
      const tools = opts?.botTools;
      if (!tools) throw new Error("bot tools were not offered to a bot turn");
      const tool = await runBotToolCall(
        "ask_bot",
        { bot: "Expert", message: "What is 2+2?" },
        tools,
      );
      return poolAnswer(`The expert says: ${tool}`);
    });
    const { handle, ws, key } = await pairedSocket();

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "bot_run", id: analyst.id, text: "Check 2+2" })),
    );

    const entries = readBotThread(analyst.id);
    expect(entries.map((e) => e.role)).toEqual(["user", "peer", "bot"]);
    expect(entries[1]).toMatchObject({
      role: "peer",
      from: "Expert",
      question: "What is 2+2?",
      text: "Four",
      ok: true,
    });
    expect(entries[2]).toMatchObject({ role: "bot", ok: true });
    expect(entries[2]?.text).toContain("Expert answered");
    expect(sealedFrames(ws, key).some((f) => f.type === "prompt_result")).toBe(true);
  });

  it("makes a document in a turn, and sends its bytes when the phone asks for it", async () => {
    const writer = saveBot({ name: "Writer", systemPrompt: "Make sheets." });
    vi.mocked(runPoolTurn).mockImplementation(async (_prompt, _model, opts) => {
      const tools = opts?.botTools;
      if (!tools) throw new Error("bot tools were not offered to a bot turn");
      await runBotToolCall(
        "create_document",
        {
          kind: "xlsx",
          title: "Sales",
          sheets: [
            {
              name: "Q1",
              columns: ["Item", "Units"],
              rows: [["Apples", 3]],
              charts: [{ labels: ["Apples"], series: [{ name: "Units", values: [3] }] }],
            },
          ],
        },
        tools,
      );
      return poolAnswer("Here is the sheet.");
    });
    const { handle, ws, key } = await pairedSocket();

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "bot_run", id: writer.id, text: "Make a sales sheet" })),
    );
    const reply = readBotThread(writer.id).slice(-1)[0];
    const attachment = reply?.attachments?.[0];
    expect(attachment).toMatchObject({ filename: "Sales.xlsx" });

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "document_get", botId: writer.id, id: attachment?.id })),
    );
    const data = sealedFrames(ws, key).find((f) => f.type === "document_data");
    expect(data).toMatchObject({ filename: "Sales.xlsx" });
    const zip = await JSZip.loadAsync(Buffer.from(String(data?.base64), "base64"));
    expect(await zip.file("xl/workbook.xml")?.async("string")).toContain('name="Q1"');
  });

  it("refuses a document id that is not in the bot's thread", async () => {
    const writer = saveBot({ name: "Writer", systemPrompt: "Make sheets." });
    const { handle, ws, key } = await pairedSocket();

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "document_get", botId: writer.id, id: "nope" })),
    );

    const err = sealedFrames(ws, key).find((f) => f.type === "error");
    expect(err).toMatchObject({ reason: "document_not_found" });
  });

  it("sends a bot's approval to the open phones when the phone that sent the message has gone", async () => {
    const analyst = saveBot({ name: "Analyst", systemPrompt: "Analyse." });
    saveBot({ name: "Expert", systemPrompt: "Know the maths." });
    const first = await pairedSocket();
    const second = await pairAnother(first.handle);
    vi.mocked(runPoolTurn).mockImplementation(async (prompt, _model, opts) => {
      if (prompt.includes("asks you:")) return poolAnswer("Four");
      // The phone that sent the message drops off before the step asks.
      first.ws.close();
      const allowed = await opts?.onApproval?.("Ask Expert: What is 2+2?");
      if (!allowed) return poolAnswer("Refused.");
      const tools = opts?.botTools;
      if (!tools) throw new Error("bot tools were not offered to a bot turn");
      const tool = await runBotToolCall(
        "ask_bot",
        { bot: "Expert", message: "What is 2+2?" },
        tools,
      );
      return poolAnswer(`The expert says: ${tool}`);
    });

    const turn = first.handle.binary(
      first.ws as unknown as WebSocket,
      sealText(first.key, JSON.stringify({ type: "bot_run", id: analyst.id, text: "Check 2+2" })),
    );
    const prompt = await frameOf(second.ws, second.key, "tool_approval");
    expect(prompt).toMatchObject({
      summary: "Ask Expert: What is 2+2?",
      bot: "Analyst",
      labels: ["Allow", "Deny"],
    });
    // The answer comes from the second phone, through the same host.
    await first.handle.binary(
      second.ws as unknown as WebSocket,
      sealText(second.key, JSON.stringify({ type: "approval", id: prompt.id, decision: "Allow" })),
    );
    await turn;
    expect(readBotThread(analyst.id).map((e) => e.role)).toEqual(["user", "peer", "bot"]);
  });

  it("refuses a bot's step at once when no phone is open, instead of waiting for one", async () => {
    const analyst = saveBot({ name: "Analyst", systemPrompt: "Analyse." });
    saveBot({ name: "Expert", systemPrompt: "Know the maths." });
    const { handle, ws, key } = await pairedSocket();
    vi.mocked(runPoolTurn).mockImplementation(async (prompt, _model, opts) => {
      if (prompt.includes("asks you:")) return poolAnswer("Four");
      // The only phone drops off before the step asks, so no phone can answer.
      ws.close();
      const allowed = await opts?.onApproval?.("Ask Expert: What is 2+2?");
      return poolAnswer(allowed ? "Allowed." : "Refused.");
    });

    await handle.binary(
      ws as unknown as WebSocket,
      sealText(key, JSON.stringify({ type: "bot_run", id: analyst.id, text: "Check 2+2" })),
    );
    expect(readBotThread(analyst.id).find((e) => e.role === "bot")?.text).toBe("Refused.");
  });
});
