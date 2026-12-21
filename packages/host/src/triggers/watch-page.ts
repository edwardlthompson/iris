import { createHash } from "node:crypto";
import { assertSafePublicUrlWithDns } from "../ssrf-guard.js";

/** DNS-pinned SSRF check for watched page URLs (blocks rebinding into private/metadata IPs — D-014, X-021). */
export async function checkWatchUrlAsync(raw: string): Promise<string | null> {
  const basic = checkWatchUrl(raw);
  if (basic) return basic;
  const dns = await assertSafePublicUrlWithDns(raw);
  return dns.ok ? null : dns.error;
}

/** A watched page is fetched no more often than this. */
export const WATCH_MIN_INTERVAL_MS = 15 * 60_000;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_PAGE_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;

export type WatchState = { lastCheckedAt?: number | undefined; lastHash?: string | undefined };

export type WatchCheck = {
  /** False when the page was not fetched because the last check was under 15 minutes ago. */
  checked: boolean;
  changed: boolean;
  state: WatchState;
  error?: string | undefined;
};

/**
 * Why a watched address is refused, or null when it may be watched. Only public http and https addresses are allowed.
 * Local, private and link-local hosts are refused by name and by address. A name that resolves to a private address
 * is not caught here.
 */
export function checkWatchUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "That is not a valid web address.";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "Only http and https pages can be watched.";
  }
  if (url.username || url.password) return "Credentials are not allowed in a watched address.";
  const host = url.hostname.toLowerCase().replace(/^\[(.*)\]$/, "$1");
  if (isLocalOrPrivateHost(host)) return "Local and private addresses cannot be watched.";
  return null;
}

function isLocalOrPrivateHost(host: string): boolean {
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (host.includes(":")) {
    return (
      host === "::" ||
      host === "::1" ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:")
    );
  }
  return false;
}

/** Extract a CSS-like tag/id/class scope or JSONPath dot-path before hashing a watched page (C-007). */
export function extractWatchedScope(
  raw: string,
  opts?: { selector?: string | undefined; jsonPath?: string | undefined },
): string {
  if (opts?.jsonPath) {
    try {
      const obj = JSON.parse(raw) as unknown;
      const val = opts.jsonPath
        .replace(/^\$\.?/, "")
        .split(".")
        .filter(Boolean)
        .reduce<unknown>(
          (acc, k) =>
            acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined,
          obj,
        );
      return JSON.stringify(val ?? null);
    } catch {
      return raw;
    }
  }
  const sel = opts?.selector?.trim();
  if (!sel) return raw;
  if (sel.startsWith("#")) {
    const id = sel.slice(1).replace(/[^a-zA-Z0-9_-]/g, "");
    const m = new RegExp(
      `<([a-z0-9]+)[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
      "i",
    ).exec(raw);
    return m?.[2] ?? raw;
  }
  if (sel.startsWith(".")) {
    const cls = sel.slice(1).replace(/[^a-zA-Z0-9_-]/g, "");
    const m = new RegExp(
      `<([a-z0-9]+)[^>]*\\bclass=["'][^"']*\\b${cls}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
      "i",
    ).exec(raw);
    return m?.[2] ?? raw;
  }
  const tag = sel.replace(/[^a-zA-Z0-9]/g, "");
  if (tag) {
    const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(raw);
    if (m?.[1]) return m[1];
  }
  return raw;
}

/**
 * Checks a watched page against the last check. The first check only sets the baseline. A later check fires when the
 * text changed. Spacing is ignored, so a reflowed page does not count as a change. A failed fetch keeps the last hash.
 */
export async function checkWatchedPage(
  state: WatchState,
  now: number,
  fetchText: (url: string) => Promise<string>,
  url: string,
  opts?: { selector?: string | undefined; jsonPath?: string | undefined },
): Promise<WatchCheck> {
  if (state.lastCheckedAt !== undefined && now - state.lastCheckedAt < WATCH_MIN_INTERVAL_MS) {
    return { checked: false, changed: false, state };
  }
  const refused = checkWatchUrl(url);
  if (refused) {
    return {
      checked: true,
      changed: false,
      state: { ...state, lastCheckedAt: now },
      error: refused,
    };
  }
  let text: string;
  try {
    text = await fetchText(url);
  } catch (err) {
    return {
      checked: true,
      changed: false,
      state: { ...state, lastCheckedAt: now },
      error: errorText(err),
    };
  }
  const scoped = extractWatchedScope(text, opts);
  const hash = createHash("sha256").update(scoped.replace(/\s+/g, " ").trim()).digest("hex");
  return {
    checked: true,
    changed: state.lastHash !== undefined && state.lastHash !== hash,
    state: { lastCheckedAt: now, lastHash: hash },
  };
}

/**
 * Fetches a watched page's text. Every redirect is checked again, the request times out after 15 seconds, and the body
 * is read up to 1 MB.
 */
export async function fetchPageText(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const refused = await checkWatchUrlAsync(current);
    if (refused) throw new Error(refused);
    const res = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new Error(`The page redirected (${res.status}) without a location.`);
      current = new URL(next, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`The page answered ${res.status}.`);
    return readCapped(res);
  }
  throw new Error("The page redirected too many times.");
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (bytes < MAX_PAGE_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text + decoder.decode();
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
