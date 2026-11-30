import { z } from "zod";
import type { UsageResult } from "./types.js";

const BalanceSchema = z.object({
  total: z.object({ val: z.string() }).optional(),
});

const TEN_MINUTES = 10 * 60_000;
let memCache: { at: number; value: UsageResult } | null = null;
let inflight: Promise<UsageResult> | null = null;

export type XaiFetch = typeof fetch;

/** Prepaid balance is ledger-signed (purchases negative); display absolute USD. */
export function centsFromPrepaidTotal(val: string | undefined): number | null {
  if (val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.abs(Math.round(n));
}

export function parseXaiBalance(body: unknown, now: number, method: string): UsageResult {
  const parsed = BalanceSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      product: "grok",
      method,
      at: now,
      reason: "xAI prepaid balance had an unexpected shape",
    };
  }
  const cents = centsFromPrepaidTotal(parsed.data.total?.val);
  if (cents === null) {
    return {
      ok: false,
      product: "grok",
      method,
      at: now,
      reason: "xAI prepaid balance did not include total.val",
    };
  }
  const dollars = cents / 100;
  return {
    ok: true,
    product: "grok",
    method,
    at: now,
    email: null,
    h5Left: null,
    d7Left: null,
    reset5h: null,
    reset7d: null,
    credits: dollars,
    detail: `Prepaid balance $${dollars.toFixed(2)} (${cents} cents)`,
  };
}

async function fetchLive(fetchFn: XaiFetch): Promise<UsageResult> {
  const now = Date.now();
  const key = process.env.XAI_MANAGEMENT_KEY?.trim();
  const teamId = process.env.XAI_TEAM_ID?.trim();
  if (!key || !teamId) {
    return {
      ok: false,
      product: "grok",
      method: "none",
      at: now,
      reason:
        "No live remote usage for consumer Grok. Set XAI_MANAGEMENT_KEY and XAI_TEAM_ID for xAI Console prepaid credits",
    };
  }
  const url = `https://management-api.x.ai/v1/billing/teams/${encodeURIComponent(teamId)}/prepaid/balance`;
  const res = await fetchFn(url, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!res?.ok) {
    return {
      ok: false,
      product: "grok",
      method: "management",
      at: now,
      reason: `xAI Management API returned ${res?.status ?? "no response"}`,
    };
  }
  const body = await res.json().catch(() => null);
  return parseXaiBalance(body, now, "management");
}

/** xAI Console prepaid balance. Cached ~10 minutes. */
export async function readGrokQuota(fetchFn: XaiFetch = fetch): Promise<UsageResult> {
  const now = Date.now();
  if (memCache && now - memCache.at < TEN_MINUTES) return memCache.value;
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

export function resetGrokQuotaCache(): void {
  memCache = null;
  inflight = null;
}
