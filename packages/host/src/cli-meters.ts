import { stubUsage, type UsageProduct, type UsageSnapshot } from "@iris/adapter-cursor";
import type { UsageResult } from "@iris/usage";
import { officialAntigravityProducts } from "./antigravity-meters.js";
import type { AgQuotaResult } from "./antigravity-quota.js";
import type { CliLegId } from "./cli-leg-specs.js";
import { cliIrisUsage, cliLimitNow, cliSnapshots } from "./cli-leg-shared.js";
import { describeCliMeter, type CliMeter } from "./usage-products.js";
import type { LastSeen } from "./usage-snapshots.js";
import { isLegDisconnected } from "./leg-disconnect.js";

const HOUR = 60 * 60_000;

/** The Cursor account's name for its dial, the same as its leg's label on Legs. The dial keeps it whether or not the read works. */
export const CURSOR_ACCOUNT_LABEL = "Cursor";

/**
 * The Cursor account's base usage, before the meters are applied: a live reading wins, then a good account read, and
 * otherwise an empty meter. Every branch carries the Grok Build name. A failed read used to fall back to a product
 * called "Cursor", so the dial changed its name whenever the read failed.
 */
export function cursorAccountBase(
  live: UsageSnapshot | null,
  quota: UsageResult | null,
): UsageSnapshot {
  if (live) return live;
  if (quota?.ok && quota.d7Left !== null) {
    return {
      mode: "left",
      source: "chip",
      products: [
        {
          id: "cursor",
          program: "cursor",
          label: CURSOR_ACCOUNT_LABEL,
          name: CURSOR_ACCOUNT_LABEL,
          models: "From Cursor account",
          h5Left: quota.h5Left,
          d7Left: quota.d7Left,
          reset7d: quota.reset7d ?? "period",
          h5Disabled: true,
        },
      ],
    };
  }
  const empty = stubUsage(0);
  return {
    ...empty,
    products: empty.products.map((p) => ({
      ...p,
      label: CURSOR_ACCOUNT_LABEL,
      name: CURSOR_ACCOUNT_LABEL,
    })),
  };
}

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
  /** The installed Antigravity CLI's version, so the dial shows its indicators only from 1.5.28. */
  antigravityVersion?: string | null;
  /** Share of the Antigravity context window the last turn used, or null when no turn reported one. */
  antigravityContextPct?: number | null;
  /** Headless Cursor Admin/session reading. */
  cursorQuota?: UsageResult | null;
  /** xAI Management prepaid reading for Grok Build. */
  grokQuota?: UsageResult | null;
  now: number;
}): void {
  const { usage, live, now } = args;
  const store = cliSnapshots();

  // A disconnected Cursor leg keeps no meter on the bar, the same way a disconnected Grok Build leg keeps none.
  if (isLegDisconnected("cursor")) usage.products = usage.products.filter((p) => p.id !== "cursor");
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
        cliVersion: args.antigravityVersion ?? null,
        contextPct: args.antigravityContextPct ?? null,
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
    // Its own dial name, so the Grok Build CLI dial is not mistaken for the Cursor account dial.
    const product = cliProduct("grok-cli", "grok", "Grok CLI", "Grok Build CLI", meter);
    if (gq?.ok && gq.credits !== null) {
      product.models = `xAI prepaid $${gq.credits.toFixed(2)} (${gq.method}). ${meter.models}`;
    }
    usage.products.push(product);
  }
}
