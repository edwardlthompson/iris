import type { UsageProduct, UsageSnapshot } from "@iris/adapter-cursor";
import type { UsageResult } from "@iris/usage";
import { officialAntigravityProducts } from "./antigravity-meters.js";
import type { AgQuotaResult } from "./antigravity-quota.js";
import type { CliLegId } from "./cli-leg-specs.js";
import { cliIrisUsage, cliLimitNow, cliSnapshots } from "./cli-leg-shared.js";
import { describeCliMeter, type CliMeter } from "./usage-products.js";
import type { LastSeen } from "./usage-snapshots.js";

const HOUR = 60 * 60_000;

function meterFor(
  leg: CliLegId,
  now: number,
  seen: LastSeen | null,
  live: boolean,
  liveFrom?: "chip" | "account",
): CliMeter {
  return describeCliMeter({
    now,
    iris5h: cliIrisUsage(leg, now - 5 * HOUR, now),
    iris7d: cliIrisUsage(leg, now - 7 * 24 * HOUR, now),
    sinceLastSeen: seen && !live ? cliIrisUsage(leg, seen.at, now) : null,
    parked: cliLimitNow(leg),
    lastSeen: seen,
    live,
    ...(liveFrom ? { liveFrom } : {}),
  });
}

function cliProduct(
  id: string,
  program: string,
  label: string,
  name: string,
  meter: CliMeter,
): UsageProduct {
  return {
    id,
    program,
    label,
    name,
    models: meter.models,
    h5Left: meter.h5Left,
    d7Left: meter.d7Left,
    reset7d: meter.reset7d,
    h5Disabled: meter.h5Left === null,
    stale: meter.stale,
    asOf: meter.asOf,
  };
}

/**
 * Gives every connected command-line leg a meter. Headless Cursor account readings beat the CDP
 * chip. What Iris ran is always counted.
 */
export function applyCliMeters(args: {
  usage: UsageSnapshot;
  live: UsageSnapshot | null;
  cursorReady: boolean;
  antigravityReady: boolean;
  grokReady: boolean;
  antiProducts: UsageProduct[];
  /** Antigravity's own reading from its CLI, or null when it could not be taken. */
  agyQuota?: AgQuotaResult | null;
  /** Headless Cursor Admin/session reading. */
  cursorQuota?: UsageResult | null;
  /** xAI Management prepaid reading for Grok Build. */
  grokQuota?: UsageResult | null;
  now: number;
}): void {
  const { usage, live, now } = args;
  const store = cliSnapshots();

  const cursor = usage.products.find((p) => p.id === "cursor");
  const accountLeft =
    args.cursorQuota?.ok && args.cursorQuota.d7Left !== null ? args.cursorQuota.d7Left : null;
  const chipLeft = live?.products[0]?.d7Left ?? null;
  const cursorNow = accountLeft ?? chipLeft;
  const liveFrom: "chip" | "account" | undefined =
    accountLeft !== null ? "account" : chipLeft !== null ? "chip" : undefined;
  if (cursorNow !== null) {
    store.remember(
      [
        {
          id: "cursor",
          d7Left: cursorNow,
          reset7d: args.cursorQuota?.ok ? (args.cursorQuota.reset7d ?? "period") : "period",
        },
      ],
      now,
    );
  }
  const cursorSeen: LastSeen | null =
    cursorNow !== null
      ? {
          at: now,
          h5Left: args.cursorQuota?.ok ? args.cursorQuota.h5Left : null,
          d7Left: cursorNow,
          reset5h: null,
          reset7d: args.cursorQuota?.ok ? (args.cursorQuota.reset7d ?? "period") : "period",
        }
      : store.lastSeen("cursor");
  if (cursor) {
    const meter = meterFor("cursor", now, cursorSeen, cursorNow !== null, liveFrom);
    Object.assign(cursor, {
      models: meter.models,
      h5Left: meter.h5Left,
      d7Left: meter.d7Left,
      reset7d: meter.reset7d ?? cursor.reset7d,
      h5Disabled: true,
      stale: meter.stale,
      asOf: meter.asOf,
    });
  }

  if (args.antigravityReady && args.agyQuota?.ok) {
    for (const p of usage.products) {
      if (String(p.id).startsWith("ag-")) p.hidden = true;
    }
    usage.products.push(
      ...officialAntigravityProducts({
        quota: args.agyQuota.quota,
        iris5h: cliIrisUsage("antigravity", now - 5 * HOUR, now),
        iris7d: cliIrisUsage("antigravity", now - 7 * 24 * HOUR, now),
        parked: cliLimitNow("antigravity"),
      }),
    );
  } else if (args.antigravityReady) {
    const rep = args.antiProducts.find((p) => /gemini/i.test(p.id)) ?? args.antiProducts[0];
    const agyNow: LastSeen | null = rep
      ? {
          at: now,
          h5Left: rep.h5Left,
          d7Left: rep.d7Left,
          reset5h: rep.reset5h ?? null,
          reset7d: rep.reset7d ?? null,
        }
      : null;
    if (agyNow) {
      store.remember(
        [
          {
            id: "agy-cli",
            h5Left: agyNow.h5Left,
            d7Left: agyNow.d7Left,
            reset5h: agyNow.reset5h,
            reset7d: agyNow.reset7d,
          },
        ],
        now,
      );
    }
    const meter = meterFor(
      "antigravity",
      now,
      agyNow ?? store.lastSeen("agy-cli"),
      agyNow !== null,
    );
    usage.products.push(
      cliProduct("agy-cli", "antigravity-cli", "Antigravity", "Antigravity CLI", meter),
    );
  }

  if (args.grokReady) {
    const gq = args.grokQuota;
    const meter = meterFor("grok", now, null, false);
    const product = cliProduct("grok-cli", "grok", "Grok Build", "Grok Build CLI", meter);
    if (gq?.ok && gq.credits !== null) {
      product.models = `xAI prepaid $${gq.credits.toFixed(2)} (${gq.method}). ${meter.models}`;
    }
    usage.products.push(product);
  }
}
