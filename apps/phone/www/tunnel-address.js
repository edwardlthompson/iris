/**
 * The host's current tunnel address, read from its secret gist. The host seals each device's address under a key derived
 * from that device's token (packages/relay-core/src/address.ts), so GitHub holds only ciphertext, and the file name
 * identifies no device. Pure apart from the fetch, which takes an injected function: no DOM, storage or native calls.
 */
import { hkdf } from "./vendor/noble-hashes-1.8.0/hkdf.js";
import { sha256 } from "./vendor/noble-hashes-1.8.0/sha2.js";
import { bytesToHex, openText } from "./secure-channel.js";

const ADDRESS_INFO = "iris-address|v1";
const NAME_INFO = "iris-address-name|v1";
const FILE_PREFIX = "iris-address-";
const NO_SALT = new Uint8Array(0);
const GIST_API = "https://api.github.com/gists/";
const GIST_ID = /^[0-9a-f]{1,64}$/;
const RETRY_MIN_MS = 30_000;
const RETRY_MAX_MS = 120_000;
const enc = new TextEncoder();

/** The key that seals one device's address: HKDF-SHA256 over the device's token. */
export function addressKeyFor(token) {
  return hkdf(sha256, enc.encode(token), NO_SALT, enc.encode(ADDRESS_INFO), 32);
}

/** The gist file that holds one device's address. Derived from the token, so the name alone identifies no device. */
export function addressFileFor(token) {
  return FILE_PREFIX + bytesToHex(hkdf(sha256, enc.encode(token), NO_SALT, enc.encode(NAME_INFO), 12));
}

function base64ToBytes(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** Opens one device's address. Anything that does not open under this token, or is not an address, is null. */
export function openAddress(token, sealedBase64) {
  let parsed;
  try {
    parsed = JSON.parse(openText(addressKeyFor(token), base64ToBytes(sealedBase64)));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const urlOk = parsed.url === null || typeof parsed.url === "string";
  if (!urlOk || typeof parsed.ts !== "number") return null;
  return { url: parsed.url, ts: parsed.ts };
}

/**
 * The newest address seen. A candidate at least as new replaces it; an older one is ignored, so a replayed address
 * cannot roll the link back. Equal timestamps count as newer, so a candidate that failed to connect is tried again.
 */
export function newerAddress(seen, candidate) {
  if (!candidate) return seen ?? null;
  if (!seen) return candidate;
  return candidate.ts >= seen.ts ? candidate : seen;
}

/** The cf-tunnel rung for an address: null when it is withdrawn, or is not a wss:// address. */
export function addressRung(address) {
  const url = address?.url;
  return typeof url === "string" && url.startsWith("wss://") ? { rung: "cf-tunnel", ws: url } : null;
}

/** The saved rungs with the cf-tunnel rung replaced by this one, or removed when null. The other rungs keep their order. */
export function withTunnelRung(rungs, rung) {
  const kept = (rungs || []).filter((r) => r?.rung !== "cf-tunnel");
  return rung ? [...kept, rung] : kept;
}

/**
 * The ETag to send with the next gist read. After a new build is installed the stored ETag is ignored, so the first read
 * fetches the gist in full. Otherwise a 304 "unchanged" would skip the current address, and a stale tunnel rung would
 * keep failing until the gist changed again.
 */
export function etagForBuild(storedBuild, currentBuild, storedEtag) {
  if (String(storedBuild ?? "") !== String(currentBuild)) return null;
  return storedEtag || null;
}

/** The wait before the next gist check, after this many checks in a row that brought nothing new: 30 s, then 1 min, then 2 min. */
export function refreshDelayMs(misses) {
  return Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** Math.max(0, misses));
}

/**
 * When the next gist check may run. A check that brings nothing new pushes the next one further out. Progress makes
 * the next check due at once.
 */
export function createGistPoller({ now = () => Date.now() } = {}) {
  let misses = 0;
  let nextAt = 0;
  return {
    due: () => now() >= nextAt,
    noteNoProgress() {
      nextAt = now() + refreshDelayMs(misses);
      misses += 1;
    },
    noteProgress() {
      misses = 0;
      nextAt = 0;
    },
    /** Makes the next check due at once. A return to the app asks for the address now, not after the back-off. */
    reset() {
      nextAt = 0;
    },
  };
}

/**
 * Reads this device's sealed address from the gist, asking for the gist by its ID only (no username). `etag` is the
 * last ETag: an unchanged gist answers 304, which GitHub does not count against the rate limit. Resolves
 * { status, address?, etag? }: "ok" (opened), "unchanged" (304), "missing" (no gist, or no file for this device),
 * or "error" (anything else).
 */
export async function fetchGistAddress({ gistId, token, etag = null, fetchFn = (...a) => globalThis.fetch(...a) }) {
  if (!GIST_ID.test(String(gistId || ""))) return { status: "error" };
  const headers = { Accept: "application/vnd.github+json" };
  if (etag) headers["If-None-Match"] = etag;
  let res;
  try {
    res = await fetchFn(GIST_API + gistId, { headers, cache: "no-store" });
  } catch {
    return { status: "error" };
  }
  if (res.status === 304) return { status: "unchanged", etag };
  if (res.status === 404) return { status: "missing" };
  if (!res.ok) return { status: "error" };
  let body;
  try {
    body = await res.json();
  } catch {
    return { status: "error" };
  }
  const file = body?.files?.[addressFileFor(token)];
  if (!file || typeof file.content !== "string" || file.truncated) return { status: "missing" };
  const address = openAddress(token, file.content);
  if (!address) return { status: "error" };
  return { status: "ok", address, etag: res.headers.get("ETag") };
}
