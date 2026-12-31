import type { LimitKind } from "./cli-usage.js";
import type { WindowTotals } from "./cli-usage-window.js";
import type { LastSeen } from "./usage-snapshots.js";

/** What the phone's meter for one command-line leg is built from. */
export type CliMeterInput = {
  now: number;
  iris5h: WindowTotals;
  iris7d: WindowTotals;
  /** What Iris ran since the last reading the app showed, or null when there is no reading. */
  sinceLastSeen: WindowTotals | null;
  parked: { kind: LimitKind; until: number } | null;
  lastSeen: LastSeen | null;
  /** The reading is live right now, not one kept from earlier. */
  live?: boolean;
  /** Where a live reading came from (chip = open app; account = headless session/Admin). */
  liveFrom?: "chip" | "account";
};

export type CliMeter = {
  models: string;
  h5Left: number | null;
  d7Left: number | null;
  reset7d: string | null;
  /** True when the figures are an old reading, not a live one. */
  stale: boolean;
  asOf: number | null;
};

/** A kept CLI reading shows as stale only once it is this old, so one missed check does not flip the meter. */
export const CLI_STALE_AFTER_MS = 5 * 60_000;

/** Token counts in words a person reads at a glance: 950, 41.2k, 2.5M. */
export function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

const clock = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function ran(t: WindowTotals): string {
  if (t.turns === 0) return "no turns";
  const turns = t.turns === 1 ? "1 turn" : `${t.turns} turns`;
  return `${turns}, ${fmtTokens(t.tokens)} tokens`;
}

/** Iris's own parked-limit sentence, or null when the leg may run. */
export function parkedNote(parked: CliMeterInput["parked"]): string | null {
  if (!parked) return null;
  const why = parked.kind === "exhausted" ? "a plan limit" : "a rate limit";
  return `Parked after ${why}; tries again at ${clock(parked.until)}.`;
}

export type OfficialMeterInput = {
  /** When Antigravity's usage command was read. */
  at: number;
  /** Credits the command reported, or null when it gave none. */
  credits: number | null;
  /** The command gave no figure for this model family, so the meter has nothing to show. */
  noFigure?: boolean;
  iris5h: WindowTotals;
  iris7d: WindowTotals;
  parked: CliMeterInput["parked"];
};

/**
 * The text under an Antigravity model family's meter when the figure came from Antigravity's own usage
 * command. Iris's runs are listed beside it, not taken from it: they cover every Antigravity model.
 */
export function describeOfficialMeter(input: OfficialMeterInput): string {
  const parts = [
    input.noFigure
      ? `Antigravity's /usage at ${clock(input.at)} gives no figure for this family, so there is no meter.`
      : `Official reading from Antigravity's /usage at ${clock(input.at)}.`,
  ];
  if (input.credits !== null) parts.push(`Credits left: ${input.credits}.`);
  parts.push(
    `Iris ran ${ran(input.iris5h)} in the last 5 h and ${ran(input.iris7d)} in the last 7 d, on any Antigravity model.`,
  );
  const note = parkedNote(input.parked);
  if (note) parts.push(note);
  return parts.join(" ");
}

/**
 * The meter text for one command-line leg. The leg's own remaining figure is shown only as an old
 * reading with its time, because the CLI does not report one. Iris's own turns are always counted.
 */
export function describeCliMeter(input: CliMeterInput): CliMeter {
  const parts: string[] = [];
  const seen = input.lastSeen;
  const hasReading = seen !== null && (seen.h5Left !== null || seen.d7Left !== null);
  if (seen && hasReading) {
    const readings = [
      seen.h5Left === null ? null : `5 h ${Math.round(seen.h5Left)}%`,
      seen.d7Left === null ? null : `7 d ${Math.round(seen.d7Left)}%`,
    ]
      .filter((r): r is string => r !== null)
      .join(", ");
    if (input.live && input.liveFrom === "account") {
      parts.push(`Live from Cursor account: ${readings} left.`);
    } else if (input.live) {
      parts.push(`Live from the open app: ${readings} left.`);
    } else {
      parts.push(`Last seen ${readings} left, at ${clock(seen.at)}.`);
      if (input.sinceLastSeen) parts.push(`Since then Iris ran ${ran(input.sinceLastSeen)}.`);
    }
  } else {
    parts.push("Remaining not reported by the CLI.");
  }
  parts.push(
    `Iris ran ${ran(input.iris5h)} in the last 5 h and ${ran(input.iris7d)} in the last 7 d.`,
  );
  const note = parkedNote(input.parked);
  if (note) parts.push(note);
  return {
    models: parts.join(" "),
    h5Left: hasReading ? (seen?.h5Left ?? null) : null,
    d7Left: hasReading ? (seen?.d7Left ?? null) : null,
    reset7d: hasReading ? (seen?.reset7d ?? null) : null,
    stale: hasReading && !input.live && input.now - (seen?.at ?? input.now) >= CLI_STALE_AFTER_MS,
    asOf: hasReading ? (seen?.at ?? null) : null,
  };
}

export function jevUsageProduct(
  telemetry: {
    tokensRemaining: number | null;
    tokensLimit: number | null;
    pinnedModel: string | null;
  } | null,
) {
  const limit =
    telemetry?.tokensLimit && telemetry.tokensLimit > 0 ? telemetry.tokensLimit : 100_000;
  const rem = telemetry?.tokensRemaining ?? null;
  const d7Left = rem === null ? null : Math.max(0, Math.min(100, Math.round((rem / limit) * 100)));
  const modelNote = telemetry?.pinnedModel || "System One";
  return {
    id: "jev",
    program: "jev",
    label: "Jev S1",
    name: "JevModel System One",
    models:
      rem === null ? `${modelNote} · configured` : `${modelNote} · ${fmtTokens(rem)} tokens left`,
    h5Left: null,
    d7Left,
    reset7d: "tokens",
    h5Disabled: true,
  };
}
