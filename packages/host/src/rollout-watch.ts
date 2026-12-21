export type RolloutCheckResult = {
  url: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  matchedExpected: boolean;
  checkedAt: number;
  error?: string;
};

/** Probe a deployed or local service endpoint to verify post-merge rollout health (A-031). */
export async function checkRolloutHealth(
  url: string,
  opts: { expectStatus?: number; expectBodyContains?: string; timeoutMs?: number } = {},
): Promise<RolloutCheckResult> {
  const checkedAt = Date.now();
  const expectStatus = opts.expectStatus ?? 200;
  const start = performance.now();
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) {
      return {
        url,
        ok: false,
        status: 0,
        latencyMs: 0,
        matchedExpected: false,
        checkedAt,
        error: "Only http/https URLs are supported.",
      };
    }
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8_000),
      redirect: "follow",
    });
    const latencyMs = Math.round(performance.now() - start);
    const body = opts.expectBodyContains ? (await res.text()).slice(0, 64_000) : "";
    const matchedExpected =
      res.status === expectStatus &&
      (!opts.expectBodyContains || body.includes(opts.expectBodyContains));
    return { url, ok: matchedExpected, status: res.status, latencyMs, matchedExpected, checkedAt };
  } catch (err) {
    return {
      url,
      ok: false,
      status: 0,
      latencyMs: Math.round(performance.now() - start),
      matchedExpected: false,
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
