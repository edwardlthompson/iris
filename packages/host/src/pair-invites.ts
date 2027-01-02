import { randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";
import type { DeviceRole } from "./device-scopes.js";
import { irisHome } from "./iris-home.js";

/** Default lifetime for a single-use guest/device QR invite token (15 minutes). */
export const PAIR_INVITE_TTL_MS = 15 * 60_000;

export interface PairInvite {
  token: string;
  role: DeviceRole;
  allowedBotIds?: string[] | undefined;
  label?: string | undefined;
  createdAt: number;
  expiresAt: number;
}

export interface PublicPairInvite {
  id: string;
  token: string;
  role: DeviceRole;
  allowedBotIds?: string[] | undefined;
  label?: string | undefined;
  createdAt: number;
  expiresAt: number;
}

function invitesFile(): string {
  return join(irisHome(), "pair-invites.json");
}

function readInvites(now = Date.now()): PairInvite[] {
  const raw = safeReadJson<PairInvite[]>(invitesFile(), []);
  return Array.isArray(raw) ? raw.filter((i) => i && i.token && i.expiresAt > now) : [];
}

function writeInvites(list: PairInvite[]): void {
  atomicWriteJson(invitesFile(), list.slice(-20));
}

function safeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** Create a cryptographically strong, single-use, tunnel-safe pairing invite bound to a role and optional bot IDs. */
export function createPairInvite(
  opts: {
    role?: DeviceRole | undefined;
    allowedBotIds?: string[] | undefined;
    label?: string | undefined;
    ttlMs?: number | undefined;
  },
  now = Date.now(),
): PublicPairInvite {
  const role: DeviceRole =
    opts.role === "bot_guest" ||
    opts.role === "viewer" ||
    opts.role === "approver" ||
    opts.role === "executor" ||
    opts.role === "admin"
      ? opts.role
      : "bot_guest";
  const allowedBotIds = Array.isArray(opts.allowedBotIds)
    ? [...new Set(opts.allowedBotIds.map((s) => String(s).trim()).filter(Boolean))].slice(0, 20)
    : undefined;
  const ttl = Math.max(60_000, Math.min(24 * 60 * 60_000, opts.ttlMs ?? PAIR_INVITE_TTL_MS));
  const token = randomBytes(18).toString("base64url");
  const label = String(opts.label || "")
    .trim()
    .slice(0, 60);
  const invite: PairInvite = {
    token,
    role,
    ...(allowedBotIds?.length ? { allowedBotIds } : {}),
    ...(label ? { label } : {}),
    createdAt: now,
    expiresAt: now + ttl,
  };
  const active = readInvites(now);
  active.push(invite);
  writeInvites(active);
  return { ...invite, id: token.slice(0, 8) };
}

/** Atomically verify and consume a single-use invite token. Returns the invite if valid, else null. */
export function consumePairInvite(presented: string, now = Date.now()): PairInvite | null {
  const clean = String(presented || "").trim();
  if (clean.length < 16) return null;
  const list = readInvites(now);
  const idx = list.findIndex((i) => safeEq(i.token, clean));
  if (idx < 0) return null;
  const [match] = list.splice(idx, 1);
  writeInvites(list);
  return match ?? null;
}

/** List unexpired unused invites (newest first). */
export function listActiveInvites(now = Date.now()): PublicPairInvite[] {
  return readInvites(now)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((i) => ({ ...i, id: i.token.slice(0, 8) }));
}

/** Revoke an invite by full token or short 8-char id prefix. */
export function revokePairInvite(idOrToken: string, now = Date.now()): boolean {
  const key = String(idOrToken || "").trim();
  if (!key) return false;
  const list = readInvites(now);
  const next = list.filter((i) => i.token !== key && i.token.slice(0, 8) !== key);
  if (next.length === list.length) return false;
  writeInvites(next);
  return true;
}

/** Build the deep link encoded inside pairing QR codes (compatible with `qr-pair.js`). */
export function buildInviteUrl(hostWs: string, token: string): string {
  const params = new URLSearchParams();
  if (hostWs) params.set("host", hostWs);
  params.set("invite", token);
  return `iris://pair?${params.toString()}`;
}
