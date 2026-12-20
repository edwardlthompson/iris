import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { claudeCliVersion } from "./cli-runtime.js";

/**
 * One reading of the plan's usage. The reset times are absolute (ISO 8601), so the countdown is worked out
 * from the stored time each time it is shown, and never stored as text.
 */
export interface ClaudeUsageSnapshot {
  /** Null when the body had no 5-hour window; the dial shows unknown rather than a borrowed figure. */
  sessionLeft: number | null;
  /** Null when the body had no weekly window. */
  weekLeft: number | null;
  reset5h: string | null;
  reset7d: string | null;
  /** When the reading was taken, in epoch milliseconds. */
  fetchedAt: number;
}

/** The reading the meter shows: a live one, or the last one kept and marked stale when the live request failed. */
export interface ClaudeUsageReading extends ClaudeUsageSnapshot {
  stale: boolean;
}

const USAGE_TTL_MS = 60_000;
/** A kept reading shows as stale only once it is this old. The live request runs about once a minute, so one slow or failed request does not flip the dial. */
export const USAGE_STALE_MS = 5 * 60_000;
/** The version the usage request sends when the installed CLI cannot be read. Kept at the latest release. */
export const FALLBACK_CLAUDE_CODE_VERSION = "2.1.337";
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T/;
let memCache: ClaudeUsageSnapshot | null = null;
let inflight: Promise<ClaudeUsageReading | null> | null = null;

function credsPath(): string {
  return join(homedir(), ".claude", ".credentials.json");
}

function cacheFilePath(): string {
  const base = process.env.IRIS_HOME?.trim() || join(homedir(), ".iris");
  return join(base, "claude-usage-cache.json");
}

/** An absolute time as ISO 8601, or null. Formatted text such as "3h 30m" is not a time and gives null. */
export function absoluteTime(value: unknown): string | null {
  if (typeof value !== "string" || !ISO_TIME.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** A stored reading, or null when the data does not hold one. Older files kept the time as `at`. */
function snapshotFrom(raw: unknown): ClaudeUsageSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const { sessionLeft, weekLeft } = r;
  if (sessionLeft !== null && typeof sessionLeft !== "number") return null;
  if (weekLeft !== null && typeof weekLeft !== "number") return null;
  if (typeof sessionLeft === "number" && !Number.isFinite(sessionLeft)) return null;
  if (typeof weekLeft === "number" && !Number.isFinite(weekLeft)) return null;
  if (sessionLeft === null && weekLeft === null) return null;
  const at = typeof r.fetchedAt === "number" ? r.fetchedAt : typeof r.at === "number" ? r.at : NaN;
  if (!Number.isFinite(at)) return null;
  return {
    sessionLeft: typeof sessionLeft === "number" ? clampPct(sessionLeft) : null,
    weekLeft: typeof weekLeft === "number" ? clampPct(weekLeft) : null,
    reset5h: absoluteTime(r.reset5h),
    reset7d: absoluteTime(r.reset7d),
    fetchedAt: at,
  };
}

function readDiskCache(): ClaudeUsageSnapshot | null {
  const file = cacheFilePath();
  if (!existsSync(file)) return null;
  try {
    return snapshotFrom(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}

function writeDiskCache(snapshot: ClaudeUsageSnapshot): void {
  const file = cacheFilePath();
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(snapshot), "utf8");
  } catch {
    // Best-effort cache; never fail status snapshots on read-only filesystems.
  }
}

/** True when local Claude Code OAuth credentials exist on disk. Never returns or logs tokens. */
export function hasClaudeCredentials(): boolean {
  const file = credsPath();
  if (!existsSync(file)) return false;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      claudeAiOauth?: { accessToken?: string; refreshToken?: string };
    };
    return Boolean(raw.claudeAiOauth?.accessToken || raw.claudeAiOauth?.refreshToken);
  } catch {
    return false;
  }
}

function finiteNumber(val: unknown): number {
  if (val === null || val === undefined || val === "" || typeof val === "boolean")
    return Number.NaN;
  return Number(val);
}

/** Anthropic `/api/oauth/usage` reports `utilization` as 0..100 percent used (same scale as `limits[].percent`). */
export function leftPct(bucket: unknown, fallbackPercentUsed?: unknown): number | null {
  const fromBucket =
    bucket && typeof bucket === "object"
      ? finiteNumber((bucket as { utilization?: unknown }).utilization)
      : Number.NaN;
  const used = Number.isFinite(fromBucket) ? fromBucket : finiteNumber(fallbackPercentUsed);
  if (!Number.isFinite(used)) return null;
  return Math.max(0, Math.min(100, Math.round(100 - used)));
}

/** The time left until an absolute reset, as text, counted from `now`. */
export function resetIn(iso: unknown, now = Date.now()): string | null {
  if (typeof iso !== "string" || !iso) return null;
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return "Full";
  const mins = Math.max(1, Math.round(ms / 60_000));
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins % 60}m`;
  return `${mins}m`;
}

export function parseClaudeUsageBody(body: unknown, now = Date.now()): ClaudeUsageSnapshot | null {
  if (!body || typeof body !== "object") return null;
  const rec = body as {
    five_hour?: { utilization?: unknown; resets_at?: unknown } | null;
    seven_day?: { utilization?: unknown; resets_at?: unknown } | null;
    limits?: Array<{ group?: unknown; percent?: unknown; resets_at?: unknown }> | null;
  };
  const limits = Array.isArray(rec.limits) ? rec.limits : [];
  const limSession = limits.find((l) => l?.group === "session");
  const limWeekly = limits.find((l) => l?.group === "weekly");
  const sessionLeft = leftPct(rec.five_hour, limSession?.percent);
  const weekLeft = leftPct(rec.seven_day, limWeekly?.percent);
  if (sessionLeft == null && weekLeft == null) return null;
  return {
    sessionLeft,
    weekLeft,
    reset5h: absoluteTime(rec.five_hour?.resets_at ?? limSession?.resets_at),
    reset7d: absoluteTime(rec.seven_day?.resets_at ?? limWeekly?.resets_at),
    fetchedAt: now,
  };
}

/** Prefer the CLI bars (what Claude Code shows). Fill absolute resets from the OAuth endpoint when present. */
function mergeCliAndOauth(
  cli: ClaudeUsageSnapshot | null,
  oauth: ClaudeUsageSnapshot | null,
  now: number,
): ClaudeUsageSnapshot | null {
  if (!cli && !oauth) return null;
  if (cli && !oauth) return cli;
  if (!cli && oauth) return oauth;
  return {
    sessionLeft: cli!.sessionLeft ?? oauth!.sessionLeft,
    weekLeft: cli!.weekLeft ?? oauth!.weekLeft,
    reset5h: oauth!.reset5h ?? cli!.reset5h,
    reset7d: oauth!.reset7d ?? cli!.reset7d,
    fetchedAt: now,
  };
}

async function fetchOauthClaudeUsage(now: number): Promise<ClaudeUsageSnapshot | null> {
  const file = credsPath();
  if (!existsSync(file)) return null;
  let token = "";
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      claudeAiOauth?: { accessToken?: string };
    };
    token = raw.claudeAiOauth?.accessToken ?? "";
  } catch {
    return null;
  }
  if (!token) return null;
  const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
    headers: {
      Authorization: `Bearer ${token}`,
      "anthropic-beta": "oauth-2025-04-20",
      "User-Agent": await usageUserAgent(),
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = await res.json().catch(() => null);
  return parseClaudeUsageBody(body, now);
}

async function fetchLiveClaudeUsage(now: number): Promise<ClaudeUsageSnapshot | null> {
  // CLI first: same numbers as `/usage` in the terminal. OAuth supplies absolute reset times.
  // Dynamic import avoids a cycle with cli-runtime ↔ oauth-usage.
  const { claudeCliUsage } = await import("./cli-usage.js");
  const [cli, oauth] = await Promise.all([
    claudeCliUsage({ now }).catch(() => null),
    fetchOauthClaudeUsage(now).catch(() => null),
  ]);
  return mergeCliAndOauth(cli, oauth, now);
}

/** The version in a `claude --version` line ("2.1.331 (Claude Code)"), or null when there is none. */
export function parseCliVersion(text: string): string | null {
  return /\b(\d+\.\d+\.\d+)\b/.exec(text)?.[1] ?? null;
}

let userAgent: Promise<string> | null = null;

/** The usage request's User-Agent: claude-code/<installed version>. Read once per host start, with the fallback. */
export function usageUserAgent(): Promise<string> {
  userAgent ??= claudeCliVersion()
    .then((text) => `claude-code/${parseCliVersion(text) ?? FALLBACK_CLAUDE_CODE_VERSION}`)
    .catch(() => `claude-code/${FALLBACK_CLAUDE_CODE_VERSION}`);
  return userAgent;
}

/** Re-read the installed CLI version, so a newly updated Claude Code is used on the next usage request. */
export function refreshUsageUserAgent(): Promise<string> {
  userAgent = null;
  return usageUserAgent();
}

/**
 * The last Claude usage reading, with no network call: the one in memory, or the one saved on disk across a restart.
 * Marked stale only once it is five minutes old (USAGE_STALE_MS), so one slow or failed refresh does not flip the dial.
 * Use `claudeOauthUsage()` to refresh it.
 */
export function cachedClaudeUsage(now = Date.now()): ClaudeUsageReading | null {
  const kept = memCache ?? readDiskCache();
  return kept ? { ...kept, stale: now - kept.fetchedAt >= USAGE_STALE_MS } : null;
}

/**
 * A usage ping: re-read the installed CLI version, then force one live usage request with that version.
 * Returns the fresh reading, or the last reading marked stale when the live request fails.
 */
export async function pingClaudeUsage(): Promise<ClaudeUsageReading | null> {
  await refreshUsageUserAgent();
  return claudeOauthUsage({ force: true });
}

/**
 * The plan's remaining allowance, read with Claude Code's OAuth login. Throttled to one request a minute.
 * When the live request fails, the last reading (kept in memory, or on disk across a restart) is returned
 * marked stale once it is five minutes old, with its time, so the meter shows its age rather than a number that looks current.
 * The login is never refreshed here, and the credentials file is never written.
 * `force` skips the minute throttle so a manual refresh always hits the live endpoint.
 */
export async function claudeOauthUsage(opts?: {
  force?: boolean;
}): Promise<ClaudeUsageReading | null> {
  const now = Date.now();
  if (!opts?.force && memCache && now - memCache.fetchedAt < USAGE_TTL_MS)
    return { ...memCache, stale: false };
  if (opts?.force && inflight) await inflight.catch(() => null);
  if (!inflight) {
    inflight = fetchLiveClaudeUsage(now)
      .then((fresh): ClaudeUsageReading | null => {
        if (fresh) {
          memCache = fresh;
          writeDiskCache(fresh);
          return { ...fresh, stale: false };
        }
        const kept = memCache ?? readDiskCache();
        return kept ? { ...kept, stale: Date.now() - kept.fetchedAt >= USAGE_STALE_MS } : null;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
