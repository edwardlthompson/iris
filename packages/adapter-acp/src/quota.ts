export const ACP_QUOTA_EXCEEDED = -32003;

export type QuotaMeter = {
  meterId: string;
  usedPercent?: number;
  used?: number;
  limit?: number;
  remaining?: number;
  status?: string;
};

export type QuotaPool = {
  poolId: string;
  state?: string;
  meters: QuotaMeter[];
};

export type QuotaSnapshot = { pools: QuotaPool[] };

/** Remaining percent by pool and by pool/meter. Null means the agent did not report a level. */
export type RouterQuotaView = {
  groups: Record<string, number | null>;
  /** False when every reported pool is used up or blocked. An empty snapshot can still be used. */
  available: boolean;
};

type RpcErrorLike = { code?: number; message?: string; data?: unknown };

export class AcpRpcError extends Error {
  readonly name = "AcpRpcError";

  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(`${code}: ${message}`);
  }
}

export function isQuotaExceeded(err: unknown): boolean {
  return err instanceof AcpRpcError && err.code === ACP_QUOTA_EXCEEDED;
}

/** True when an initialize reply advertises the unstable quota capability. */
export function advertisesQuota(capabilities: unknown): boolean {
  if (!capabilities || typeof capabilities !== "object") return false;
  const quota = (capabilities as { quota?: unknown }).quota;
  return quota !== undefined && quota !== null && quota !== false;
}

/** True when a session update carries the quota-exceeded error. */
export function updateIsQuotaExceeded(update: Record<string, unknown>): boolean {
  const err = update.error;
  return !!err && typeof err === "object" && (err as RpcErrorLike).code === ACP_QUOTA_EXCEEDED;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function meterFrom(raw: unknown): QuotaMeter | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const meterId = str(row.meterId);
  if (!meterId) return null;
  const meter: QuotaMeter = { meterId };
  const usedPercent = num(row.usedPercent);
  if (usedPercent !== undefined) meter.usedPercent = usedPercent;
  const used = num(row.used);
  if (used !== undefined) meter.used = used;
  const limit = num(row.limit);
  if (limit !== undefined) meter.limit = limit;
  const remaining = num(row.remaining);
  if (remaining !== undefined) meter.remaining = remaining;
  const status = str(row.status);
  if (status) meter.status = status;
  return meter;
}

function poolBlocked(state: string | undefined): boolean {
  return state !== undefined && state !== "available";
}

function remainingPct(meter: QuotaMeter, blocked: boolean): number | null {
  if (blocked || meter.status === "exceeded") return 0;
  if (meter.usedPercent !== undefined) return Math.max(0, Math.min(100, 100 - meter.usedPercent));
  if (meter.limit !== undefined && meter.limit > 0 && meter.remaining !== undefined) {
    return Math.max(0, Math.min(100, (meter.remaining / meter.limit) * 100));
  }
  if (meter.limit !== undefined && meter.limit > 0 && meter.used !== undefined) {
    return Math.max(0, Math.min(100, ((meter.limit - meter.used) / meter.limit) * 100));
  }
  return null;
}

/** Reads a `quota/status` result or a `quota/status_update`. Anything else is an empty snapshot. */
export function parseQuotaSnapshot(raw: unknown): QuotaSnapshot {
  const pools = raw && typeof raw === "object" ? (raw as { pools?: unknown }).pools : undefined;
  if (!Array.isArray(pools)) return { pools: [] };
  const parsed: QuotaPool[] = [];
  for (const pool of pools) {
    if (!pool || typeof pool !== "object") continue;
    const row = pool as Record<string, unknown>;
    const poolId = str(row.poolId);
    if (!poolId) continue;
    const meters = Array.isArray(row.meters)
      ? row.meters.map(meterFrom).filter((m): m is QuotaMeter => m !== null)
      : [];
    const parsedPool: QuotaPool = { poolId, meters };
    const state = str(row.state);
    if (state) parsedPool.state = state;
    parsed.push(parsedPool);
  }
  return { pools: parsed };
}

/** Remaining percent for each pool and each meter. The tightest meter decides the pool. */
export function routerQuotaView(raw: unknown): RouterQuotaView {
  const snapshot = parseQuotaSnapshot(raw);
  const groups: Record<string, number | null> = {};
  if (snapshot.pools.length === 0) return { groups, available: true };
  let available = false;
  for (const pool of snapshot.pools) {
    const blocked = poolBlocked(pool.state);
    if (!blocked) available = true;
    let tightest: number | null = blocked ? 0 : null;
    for (const meter of pool.meters) {
      const left = remainingPct(meter, blocked);
      groups[`${pool.poolId}/${meter.meterId}`] = left;
      if (left !== null && (tightest === null || left < tightest)) tightest = left;
    }
    groups[pool.poolId] = tightest;
  }
  return { groups, available };
}
