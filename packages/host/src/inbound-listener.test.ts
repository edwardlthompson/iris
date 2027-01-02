import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboundChannelMessage } from "./inbound-channels.js";
import {
  INBOUND_PORT,
  INBOUND_TEXT_CAP,
  loadInboundConfig,
  queueInboundMessage,
  startInboundListenerIfEnabled,
} from "./inbound-listener.js";

let dir: string;
let cfg: string;
let inbox: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-inbound-"));
  cfg = join(dir, "inbound.json");
  inbox = join(dir, "inbound-inbox.jsonl");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const SECRET = "0123456789abcdef"; // 16 characters, the minimum

function write(settings: unknown): void {
  writeFileSync(cfg, JSON.stringify(settings), "utf8");
}

const message = (over: Partial<InboundChannelMessage> = {}): InboundChannelMessage => ({
  channel: "slack",
  senderId: "U123",
  chatId: "C1",
  text: "hello team",
  isCommand: false,
  ...over,
});

describe("loadInboundConfig (FU-07, TS-2)", () => {
  it("is off when there is no file", () => {
    expect(loadInboundConfig(cfg)).toEqual({
      ok: true,
      config: { enabled: false, port: INBOUND_PORT, secret: "", allowlist: [] },
    });
  });

  it("stays off, with a reason, when the file is not JSON or not one object", () => {
    writeFileSync(cfg, "{ nope", "utf8");
    expect(loadInboundConfig(cfg)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not valid JSON/),
    });
    write([1, 2]);
    expect(loadInboundConfig(cfg)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/one settings object/),
    });
  });

  it("refuses a port outside 1024 to 65535", () => {
    write({ enabled: false, port: 80 });
    expect(loadInboundConfig(cfg)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/port/),
    });
  });

  it("will not turn the listener on without a long secret and a sender", () => {
    write({ enabled: true, secret: "short", allowlist: ["U1"] });
    expect(loadInboundConfig(cfg)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/secret/),
    });
    write({ enabled: true, secret: SECRET, allowlist: [] });
    expect(loadInboundConfig(cfg)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/allowlist/),
    });
  });

  it("reads a complete settings object, and trims and drops empty senders", () => {
    write({ enabled: true, port: 7843, secret: SECRET, allowlist: [" U1 ", "", 7, "U2"] });
    expect(loadInboundConfig(cfg)).toEqual({
      ok: true,
      config: { enabled: true, port: 7843, secret: SECRET, allowlist: ["U1", "U2"] },
    });
  });
});

describe("startInboundListenerIfEnabled", () => {
  it("does not start when the switch is off, and names the reason", async () => {
    write({ enabled: false });
    const start = vi.fn();
    const res = await startInboundListenerIfEnabled({ configFile: cfg, inboxFile: inbox, start });
    expect(res).toEqual({ started: false, reason: expect.stringMatching(/off/) });
    expect(start).not.toHaveBeenCalled();
  });

  it("listens on loopback with the configured port, secret and allowlist", async () => {
    write({ enabled: true, port: 7843, secret: SECRET, allowlist: ["U1"] });
    const start = vi.fn(async () => ({}) as never);
    const res = await startInboundListenerIfEnabled({ configFile: cfg, inboxFile: inbox, start });
    expect(res).toMatchObject({ started: true, port: 7843 });
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({ port: 7843, host: "127.0.0.1", secret: SECRET, allowlist: ["U1"] }),
    );
  });

  it("queues each message for the owner, and never starts a run", async () => {
    write({ enabled: true, port: 7843, secret: SECRET, allowlist: ["U1"] });
    let onMessage: ((m: InboundChannelMessage) => void) | undefined;
    const start = vi.fn(async (opts: { onMessage: (m: InboundChannelMessage) => void }) => {
      onMessage = opts.onMessage;
      return {} as never;
    });
    await startInboundListenerIfEnabled({
      configFile: cfg,
      inboxFile: inbox,
      start,
      now: () => 42,
    });
    onMessage?.(message());
    const lines = readFileSync(inbox, "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      at: 42,
      channel: "slack",
      senderId: "U123",
      text: "hello team",
    });
  });

  it("reports a start that fails, instead of throwing", async () => {
    write({ enabled: true, port: 7843, secret: SECRET, allowlist: ["U1"] });
    const start = vi.fn(async () => {
      throw new Error("EADDRINUSE");
    });
    const res = await startInboundListenerIfEnabled({
      configFile: cfg,
      inboxFile: inbox,
      start: start as never,
    });
    expect(res).toEqual({ started: false, reason: expect.stringMatching(/EADDRINUSE/) });
  });
});

describe("queueInboundMessage", () => {
  it("cuts a long message to the cap, and keeps the rest of the entry", () => {
    const entry = queueInboundMessage(
      inbox,
      message({ text: "x".repeat(INBOUND_TEXT_CAP + 50) }),
      7,
    );
    expect(entry.text).toHaveLength(INBOUND_TEXT_CAP);
    expect(entry).toMatchObject({ at: 7, channel: "slack", senderId: "U123" });
  });
});
