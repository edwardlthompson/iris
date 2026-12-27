/**
 * Clean-room blind relay for forwarding sealed end-to-end encrypted frames (S93-05 / brief S92-05).
 * Architecture note only — zero code copied from AGPL-3.0 caiovicentino/opencode-remote.
 * The relay stores no decryption keys and never reads, parses, or mutates frame ciphertext.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type RelayPeerRole = "host" | "phone";

export type SealedFrame = {
  channelId: string;
  frameId: string;
  sender: RelayPeerRole;
  /** Opaque end-to-end encrypted payload (base64 or hex). Never inspected by the relay. */
  ciphertext: string;
};

export type BlindRelayOpts = {
  /** Optional pairing token supplied by the host; otherwise loaded from `tokenFile` or generated once. */
  pairingToken?: string;
  /** Optional path where the pairing token persists across relay restarts. */
  tokenFile?: string;
};

export type ForwardResult =
  | { ok: true; delivered: number }
  | { ok: false; reason: "stopped" | "invalid_token" | "invalid_frame" };

type Listener = (frame: SealedFrame) => void;

function loadOrCreateToken(opts: BlindRelayOpts): string {
  if (opts.pairingToken && opts.pairingToken.trim()) return opts.pairingToken.trim();
  if (opts.tokenFile && existsSync(opts.tokenFile)) {
    const saved = readFileSync(opts.tokenFile, "utf8").trim();
    if (saved) return saved;
  }
  const fresh = randomBytes(24).toString("base64url");
  if (opts.tokenFile) {
    mkdirSync(dirname(opts.tokenFile), { recursive: true });
    const tmp = `${opts.tokenFile}.${process.pid}.tmp`;
    writeFileSync(tmp, `${fresh}\n`, "utf8");
    renameSync(tmp, opts.tokenFile);
  }
  return fresh;
}

/**
 * In-process blind relay tunnel rung.
 * Holds only a pairing token (routing credential) and opaque peer subscriptions; holds zero content keys.
 */
export function createBlindRelay(opts: BlindRelayOpts = {}) {
  const pairingToken = loadOrCreateToken(opts);
  let running = true;
  let restarts = 0;
  const channels = new Map<string, { host: Set<Listener>; phone: Set<Listener> }>();

  function channelOf(channelId: string) {
    let entry = channels.get(channelId);
    if (!entry) {
      entry = { host: new Set(), phone: new Set() };
      channels.set(channelId, entry);
    }
    return entry;
  }

  return {
    pairingToken(): string {
      return pairingToken;
    },

    status(): { running: boolean; restarts: number; channels: number } {
      return { running, restarts, channels: channels.size };
    },

    subscribe(channelId: string, role: RelayPeerRole, listener: Listener): () => void {
      const ch = channelOf(channelId);
      ch[role].add(listener);
      return () => {
        ch[role].delete(listener);
        if (ch.host.size === 0 && ch.phone.size === 0) channels.delete(channelId);
      };
    },

    forward(token: string, frame: SealedFrame): ForwardResult {
      if (!running) return { ok: false, reason: "stopped" };
      if (token !== pairingToken) return { ok: false, reason: "invalid_token" };
      if (
        !frame ||
        !frame.channelId ||
        !frame.frameId ||
        (frame.sender !== "host" && frame.sender !== "phone") ||
        typeof frame.ciphertext !== "string" ||
        frame.ciphertext.length === 0
      ) {
        return { ok: false, reason: "invalid_frame" };
      }
      const ch = channels.get(frame.channelId);
      if (!ch) return { ok: true, delivered: 0 };
      const targetRole: RelayPeerRole = frame.sender === "host" ? "phone" : "host";
      const opaque: SealedFrame = {
        channelId: frame.channelId,
        frameId: frame.frameId,
        sender: frame.sender,
        ciphertext: frame.ciphertext,
      };
      let delivered = 0;
      for (const listener of ch[targetRole]) {
        listener(opaque);
        delivered += 1;
      }
      return { ok: true, delivered };
    },

    stop(): void {
      running = false;
    },

    /** Restarts relay forwarding without rotating the pairing token. */
    restart(): { pairingToken: string; restarts: number } {
      running = true;
      restarts += 1;
      return { pairingToken, restarts };
    },
  };
}
