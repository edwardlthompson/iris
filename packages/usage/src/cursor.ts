import { z } from "zod";
import {
  loadCursorSessionCreds,
  refreshCursorAccessToken,
  resolveFreshAccessToken,
} from "./session-db.js";
import { leftFromUsedPct, resetLabel, type UsageResult } from "./types.js";

const PeriodSchema = z.object({
  billingCycleEnd: z.union([z.string(), z.number()]).optional(),
  planUsage: z
    .object({
      totalPercentUsed: z.number().optional(),
      remaining: z.number().optional(),
      limit: z.number().optional(),
    })
    .optional(),
  displayMessage: z.string().optional(),
});

/**
 * The reading is kept a minute. The host asks for it on that beat (see legs.ts), so the Grok Build dial is never more
 * than a minute old. A longer cache left the dial ten minutes behind, past the phone's five-minute stale mark.
 */
export const CURSOR_QUOTA_TTL_MS = 60_000;
let memCache: { at: number; value: UsageResult } | null = null;
let inflight: Promise<UsageResult> | null = null;

export type CursorFetch = typeof fetch;

async function fetchAdminUsage(
  apiKey: string,
  now: number,
  fetchFn: CursorFetch,
): Promise<UsageResult | null> {
  const auth = `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
  const members = await fetchFn("https://api.cursor.com/teams/members", {
    headers: { Authorization: auth },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!members?.ok) return null;
  const end = now;
  const start = now - 24 * 60 * 60_000;
  const events = await fetchFn("https://api.cursor.com/teams/filtered-usage-events", {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ startDate: start, endDate: end, page: 1, pageSize: 1 }),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  const detail = events?.ok
    ? "Admin API: team members ok; filtered-usage-events reachable"
    : "Admin API: team members ok; usage events unavailable";
  return {
    ok: true,
    product: "cursor",
    method: "admin",
    at: now,
    email: null,
    h5Left: null,
    d7Left: null,
    reset5h: null,
    reset7d: "period",
    credits: null,
    detail,
  };
}

export function parsePeriodUsage(
  body: unknown,
  now: number,
  method: string,
  email: string | null,
): UsageResult {
  const parsed = PeriodSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      product: "cursor",
      method,
      at: now,
      reason: "Cursor period usage had an unexpected shape",
    };
  }
  const used = parsed.data.planUsage?.totalPercentUsed;
  if (typeof used !== "number" || !Number.isFinite(used)) {
    return {
      ok: false,
      product: "cursor",
      method,
      at: now,
      reason: "Cursor period usage did not include totalPercentUsed",
    };
  }
  return {
    ok: true,
    product: "cursor",
    method,
    at: now,
    email,
    h5Left: null,
    d7Left: leftFromUsedPct(used),
    reset5h: null,
    reset7d: resetLabel(parsed.data.billingCycleEnd, now) ?? "period",
    credits: null,
    detail: parsed.data.displayMessage ?? null,
  };
}

async function fetchSessionUsage(now: number, fetchFn: CursorFetch): Promise<UsageResult> {
  const creds = await loadCursorSessionCreds();
  if (!creds) {
    return {
      ok: false,
      product: "cursor",
      method: "none",
      at: now,
      reason:
        "Sign in to Cursor on this machine or set CURSOR_SESSION_TOKEN (or CURSOR_API_KEY for team Admin API)",
    };
  }
  const fresh = await resolveFreshAccessToken(creds, now, fetchFn);
  if (!fresh) {
    return {
      ok: false,
      product: "cursor",
      method: creds.source,
      at: now,
      reason: "Cursor session token could not be refreshed; sign in again in Cursor",
    };
  }
  const call = (token: string) =>
    fetchFn("https://api2.cursor.sh/aiserver.v1.DashboardService/GetCurrentPeriodUsage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
      },
      body: "{}",
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);

  let method = fresh.source;
  let res = await call(fresh.token);
  if (res?.status === 401 && creds.refreshToken) {
    const next = await refreshCursorAccessToken(creds.refreshToken, fetchFn);
    if (next) {
      method = `${creds.source}+refresh`;
      res = await call(next);
    }
  }
  if (!res?.ok) {
    return {
      ok: false,
      product: "cursor",
      method,
      at: now,
      reason: `Cursor dashboard usage returned ${res?.status ?? "no response"}`,
    };
  }
  const body = await res.json().catch(() => null);
  return parsePeriodUsage(body, now, method, creds.email);
}

async function fetchLive(fetchFn: CursorFetch): Promise<UsageResult> {
  const now = Date.now();
  const key = process.env.CURSOR_API_KEY?.trim();
  if (key) {
    const admin = await fetchAdminUsage(key, now, fetchFn);
    // Admin path rarely has personal % left; still try session for the meter.
    if (admin?.ok && admin.d7Left !== null) return admin;
    const session = await fetchSessionUsage(now, fetchFn);
    if (session.ok) return { ...session, method: `admin+${session.method}` };
    if (admin?.ok) return admin;
    return session;
  }
  return fetchSessionUsage(now, fetchFn);
}

/** Headless Cursor remaining. Cached a minute. Soft-fails with a clear reason. */
export async function readCursorQuota(fetchFn: CursorFetch = fetch): Promise<UsageResult> {
  const now = Date.now();
  if (memCache && now - memCache.at < CURSOR_QUOTA_TTL_MS) return memCache.value;
  if (!inflight) {
    inflight = fetchLive(fetchFn)
      .then((value) => {
        memCache = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Test helper: clear the in-memory TTL cache. */
export function resetCursorQuotaCache(): void {
  memCache = null;
  inflight = null;
}
