import type { UsageProduct } from "@iris/adapter-cursor";
import type { AgQuota } from "./antigravity-quota.js";
import type { WindowTotals } from "./cli-usage-window.js";
import { describeOfficialMeter, type OfficialMeterInput } from "./usage-products.js";

export type OfficialAgyInput = {
  quota: AgQuota;
  /** The installed Antigravity CLI's version, from `agy --version`. Null when it is not known. */
  cliVersion?: string | null;
  /** Share of the context window the last Antigravity turn left in use. Null when no turn has reported one. */
  contextPct?: number | null;
  iris5h: WindowTotals;
  iris7d: WindowTotals;
  parked: OfficialMeterInput["parked"];
};

/** One phone meter per Antigravity model family, read from Antigravity's own usage command. */
export function officialAntigravityProducts(input: OfficialAgyInput): UsageProduct[] {
  const { quota } = input;
  return quota.groups.map((g) => ({
    id: g.id,
    program: "antigravity-cli",
    label: "Antigravity",
    name: `Antigravity · ${g.label}`,
    models: describeOfficialMeter({
      at: quota.at,
      credits: quota.credits,
      noFigure: g.h5Left === null && g.d7Left === null,
      iris5h: input.iris5h,
      iris7d: input.iris7d,
      parked: input.parked,
    }),
    h5Left: g.h5Left,
    d7Left: g.d7Left,
    reset5h: g.reset5h,
    reset7d: g.reset7d,
    h5Disabled: g.h5Left === null,
    stale: false,
    asOf: quota.at,
    cliVersion: input.cliVersion ?? null,
    contextPct: input.contextPct ?? null,
  }));
}

/**
 * The share routing assumes for a family Antigravity gives no figure for. Routing has always treated such a family as
 * available, and a real limit error still puts a hold on it (quota-holds.ts), so this keeps that behaviour unchanged.
 */
export const UNREPORTED_LEFT = 100;

/**
 * The figures routing reads for Antigravity's model families, under the names the model ladder uses. The
 * official reading is used whenever it was read; otherwise the open app's dials are.
 */

/** The lower of the 5-hour and weekly figures: a family has only as much as the window that runs out first. */
function lowerLeft(h5: number | null, d7: number | null): number | null {
  if (h5 === null) return d7;
  if (d7 === null) return h5;
  return Math.min(h5, d7);
}

export function antigravityGroups(
  products: UsageProduct[],
  quota: AgQuota | null,
): Record<string, number | null> {
  const groups: Record<string, number | null> = {};
  if (quota) {
    for (const g of quota.groups) {
      groups[g.id === "agy-gemini" ? "ag-gemini" : "ag-claudegpt"] =
        lowerLeft(g.h5Left, g.d7Left) ?? UNREPORTED_LEFT;
    }
    return groups;
  }
  for (const p of products) {
    if (String(p.id).startsWith("ag-")) groups[p.id] = lowerLeft(p.h5Left, p.d7Left);
  }
  return groups;
}
