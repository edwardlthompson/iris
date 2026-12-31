import type { IncomingHttpHeaders } from "node:http";

/** Most sockets allowed to sit unpaired at once. The next one is refused. */
export const PENDING_MAX = 5;
/** How long an unpaired socket may sit silent before it is closed. Each message from it starts this window again. */
export const PENDING_IDLE_MS = 10_000;
/** The most an unpaired socket may stay open in all, however often it sends. */
export const PENDING_CAP_MS = 60_000;
/** Failed proofs or codes from one address before it is refused for a while. */
export const FAILURE_MAX = 5;
export const FAILURE_WINDOW_MS = 60_000;
export const FAILURE_BLOCK_MS = 60_000;

/**
 * The legacy plaintext pairing (`{type:"pair", token}`) is refused unless IRIS_LEGACY_PLAINTEXT_PAIR is exactly "1".
 * Only exactly "1" counts, so a stray "true" or "yes" in the environment does not reopen it.
 */
export function legacyPlainPairAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.IRIS_LEGACY_PLAINTEXT_PAIR === "1";
}

/** A socket's handshake headers and the address it came from. */
export interface ConnInfo {
  headers: IncomingHttpHeaders;
  remote: string | undefined;
}

/**
 * True when the request came through a Cloudflare tunnel. The tunnel adds these headers and the LAN never
 * does, so code pairing (the six-digit code) is refused for a tunnel request.
 */
export function viaTunnel(headers: IncomingHttpHeaders): boolean {
  return Boolean(headers["cf-ray"] || headers["cf-connecting-ip"]);
}

const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * The address that failed proofs are counted against. Every request through the tunnel arrives from loopback, so
 * they would all share one count; there the cf-connecting-ip header names the phone. The header is read only from
 * loopback, where only cloudflared sends, so a LAN client cannot choose the address it is counted as.
 */
export function clientAddress(info: ConnInfo): string {
  const remote = info.remote ?? "";
  if (!LOOPBACK_ADDRESSES.has(remote)) return remote;
  const header = info.headers["cf-connecting-ip"];
  const client = (Array.isArray(header) ? header[0] : header)?.trim();
  return client ? client : remote;
}

/**
 * True for the PC's own connection: it comes from loopback and not through the tunnel. Only the PC may read or change the
 * device list. A phone on the home network, or one reached through the tunnel, never counts.
 */
export function isPcConnection(info: ConnInfo): boolean {
  return LOOPBACK_ADDRESSES.has(info.remote ?? "") && !viaTunnel(info.headers);
}

export interface FailureLimiter {
  blocked(key: string): boolean;
  fail(key: string): void;
  clear(key: string): void;
}

/** Counts failed proofs or codes per address, and refuses an address that keeps failing for a while. */
export function createFailureLimiter(
  opts: { max?: number; windowMs?: number; blockMs?: number; now?: () => number } = {},
): FailureLimiter {
  const max = opts.max ?? FAILURE_MAX;
  const windowMs = opts.windowMs ?? FAILURE_WINDOW_MS;
  const blockMs = opts.blockMs ?? FAILURE_BLOCK_MS;
  const now = opts.now ?? Date.now;
  const records = new Map<string, { hits: number[]; blockedUntil: number }>();
  return {
    blocked(key) {
      const record = records.get(key);
      return record !== undefined && now() < record.blockedUntil;
    },
    fail(key) {
      const t = now();
      const record = records.get(key) ?? { hits: [], blockedUntil: 0 };
      record.hits = record.hits.filter((hit) => t - hit < windowMs);
      record.hits.push(t);
      if (record.hits.length >= max) {
        record.blockedUntil = t + blockMs;
        record.hits = [];
      }
      records.set(key, record);
    },
    clear(key) {
      records.delete(key);
    },
  };
}

/**
 * New devices one address may be issued per hour. A phone pairs by code once and then reconnects with its token, so a
 * real phone is nowhere near this. A client that pairs again and again (Dec 15 2026: 595 pairings in one day) is stopped.
 */
export const NEW_DEVICES_PER_HOUR = 20;

/** Counts events per key over a sliding window: at most `max` per key in `windowMs`. */
export function createPairLimiter(opts: { max: number; windowMs: number; now?: () => number }): {
  allow(key: string): boolean;
} {
  const now = opts.now ?? Date.now;
  const hits = new Map<string, number[]>();
  return {
    allow(key: string): boolean {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((hit) => t - hit < opts.windowMs);
      if (recent.length >= opts.max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      return true;
    },
  };
}

export interface PendingGate {
  /** Admits an unpaired socket. False when the pending limit is full. onIdle runs if it never pairs. */
  admit(sock: object, onIdle: () => void): boolean;
  /** The socket sent a message: its idle window starts again, but it never runs past the total cap. */
  touch(sock: object): void;
  /** The socket paired, or closed: stop its idle timer. */
  release(sock: object): void;
  size(): number;
}

interface PendingEntry {
  timer?: ReturnType<typeof setTimeout>;
  /** The moment the socket must be closed by, whatever it sends. */
  deadline: number;
  onIdle: () => void;
}

export function createPendingGate(
  opts: { max?: number; idleMs?: number; capMs?: number; now?: () => number } = {},
): PendingGate {
  const max = opts.max ?? PENDING_MAX;
  const idleMs = opts.idleMs ?? PENDING_IDLE_MS;
  const capMs = opts.capMs ?? PENDING_CAP_MS;
  const now = opts.now ?? Date.now;
  const entries = new Map<object, PendingEntry>();
  // Starts the next wait: the idle window, cut short so the socket never outlives its cap.
  const arm = (sock: object, entry: PendingEntry): void => {
    if (entry.timer) clearTimeout(entry.timer);
    const wait = Math.max(0, Math.min(idleMs, entry.deadline - now()));
    const timer = setTimeout(() => {
      entries.delete(sock);
      entry.onIdle();
    }, wait);
    timer.unref?.();
    entry.timer = timer;
  };
  return {
    admit(sock, onIdle) {
      if (entries.size >= max) return false;
      const entry: PendingEntry = { deadline: now() + capMs, onIdle };
      entries.set(sock, entry);
      arm(sock, entry);
      return true;
    },
    touch(sock) {
      const entry = entries.get(sock);
      if (entry) arm(sock, entry);
    },
    release(sock) {
      const entry = entries.get(sock);
      if (entry?.timer) clearTimeout(entry.timer);
      entries.delete(sock);
    },
    size() {
      return entries.size;
    },
  };
}

/** The part of a socket the gate needs: it hears when the socket closes. */
export interface PendingSocket {
  once(event: "close", listener: () => void): unknown;
}

/**
 * Admits a new, unpaired socket to the gate. The gate counts live unpaired sockets: a socket that closes before it pairs
 * gives its slot back at once. Otherwise each abandoned attempt holds a slot for the whole idle window, and a few quick
 * retries lock every other phone out for ten seconds.
 */
export function admitPendingSocket(
  gate: PendingGate,
  sock: PendingSocket,
  onIdle: () => void,
  onRefused?: () => void,
): boolean {
  if (!gate.admit(sock, onIdle)) {
    onRefused?.();
    return false;
  }
  sock.once("close", () => gate.release(sock));
  return true;
}
