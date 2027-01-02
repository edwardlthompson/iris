import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Server } from "node:http";
import { startInboundWebhookServer } from "./inbound-server.js";
import type { InboundChannelMessage } from "./inbound-channels.js";

/**
 * The inbound channel listener (FU-07, decision TS-2). It is the only production caller of startInboundWebhookServer.
 * It starts only when the owner turns it on in inbound.json, on 127.0.0.1 and port 7843, with a secret of at least
 * 16 characters and a non-empty sender allowlist. A message from a channel is queued for the owner to read. It never
 * starts a run: a run starts only from the owner's own phone.
 */

export const INBOUND_PORT = 7843;
export const INBOUND_SECRET_MIN = 16;
/** A queued message keeps this many characters of its text. A longer message is cut, not refused. */
export const INBOUND_TEXT_CAP = 2000;

export type InboundConfig = {
  enabled: boolean;
  port: number;
  secret: string;
  allowlist: string[];
};

export type InboundConfigResult =
  { ok: true; config: InboundConfig } | { ok: false; error: string };

const OFF: InboundConfig = { enabled: false, port: INBOUND_PORT, secret: "", allowlist: [] };

export function inboundConfigFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "inbound.json");
}

export function inboundInboxFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "inbound-inbox.jsonl");
}

/**
 * Reads inbound.json. A missing file means off. A file that does not parse, or a setting out of range, is reported and
 * the listener stays off, so a broken file never opens a port.
 */
export function loadInboundConfig(file: string): InboundConfigResult {
  if (!existsSync(file)) return { ok: true, config: { ...OFF, allowlist: [] } };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { ok: false, error: "inbound.json is not valid JSON, so the listener stays off." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      error: "inbound.json must hold one settings object, so the listener stays off.",
    };
  }
  const v = raw as Record<string, unknown>;
  const enabled = v.enabled === true;
  const port = v.port === undefined ? INBOUND_PORT : v.port;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1024 || port > 65535) {
    return { ok: false, error: "inbound.json port must be a whole number from 1024 to 65535." };
  }
  const secret = typeof v.secret === "string" ? v.secret : "";
  const allowlist = Array.isArray(v.allowlist)
    ? v.allowlist
        .filter((s): s is string => typeof s === "string" && s.trim() !== "")
        .map((s) => s.trim())
    : [];
  if (enabled && secret.length < INBOUND_SECRET_MIN) {
    return {
      ok: false,
      error: `inbound.json needs a secret of at least ${INBOUND_SECRET_MIN} characters to turn the listener on.`,
    };
  }
  if (enabled && allowlist.length === 0) {
    return {
      ok: false,
      error: "inbound.json needs at least one sender in allowlist to turn the listener on.",
    };
  }
  return { ok: true, config: { enabled, port, secret, allowlist } };
}

/** One queued channel message, as the owner reads it. The text is cut to the cap. */
export type QueuedInbound = {
  at: number;
  channel: InboundChannelMessage["channel"];
  senderId: string;
  text: string;
};

export function queueInboundMessage(
  file: string,
  msg: InboundChannelMessage,
  now: number,
): QueuedInbound {
  const entry: QueuedInbound = {
    at: now,
    channel: msg.channel,
    senderId: String(msg.senderId ?? ""),
    text: String(msg.text ?? "").slice(0, INBOUND_TEXT_CAP),
  };
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(entry)}\n`, "utf8");
  return entry;
}

export type StartResult =
  { started: true; port: number; server: Server } | { started: false; reason: string };

/**
 * Starts the listener if inbound.json turns it on. It returns why it did not start, so the host can log one line.
 * Nothing in this function starts a run.
 */
export async function startInboundListenerIfEnabled(opts: {
  configFile?: string | undefined;
  inboxFile?: string | undefined;
  now?: (() => number) | undefined;
  start?: typeof startInboundWebhookServer | undefined;
}): Promise<StartResult> {
  const loaded = loadInboundConfig(opts.configFile ?? inboundConfigFile());
  if (!loaded.ok) return { started: false, reason: loaded.error };
  const cfg = loaded.config;
  if (!cfg.enabled)
    return { started: false, reason: "The inbound listener is off (inbound.json)." };
  const inbox = opts.inboxFile ?? inboundInboxFile();
  const now = opts.now ?? Date.now;
  const start = opts.start ?? startInboundWebhookServer;
  try {
    const server = await start({
      port: cfg.port,
      host: "127.0.0.1",
      secret: cfg.secret,
      allowlist: cfg.allowlist,
      onMessage: (msg) => {
        queueInboundMessage(inbox, msg, now());
      },
    });
    return { started: true, port: cfg.port, server };
  } catch (err) {
    return {
      started: false,
      reason: `The inbound listener could not start: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
