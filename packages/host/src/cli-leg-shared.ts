import { CLI_CATALOG } from "./cli-setup-catalog.js";
import { createCliStatusReader } from "./cli-setup.js";
import { productionProbe } from "./cli-setup-probe.js";
import { createInstallRuntime } from "./cli-install-runtime.js";
import { createCliLegReadiness } from "./cli-leg-registry.js";
import { isLegDisconnected } from "./leg-disconnect.js";
import type { CliLegId } from "./cli-leg-specs.js";
import type { LimitKind } from "./cli-usage.js";
import type { WindowTotals } from "./cli-usage-window.js";
import { createUsageSnapshotStore } from "./usage-snapshots.js";

/**
 * The one status reader and readiness check the command-line legs share, so a sign-in or install is
 * seen by the routing, the setup sheet and the prompt path at once.
 */
export const cliStatusReader = createCliStatusReader(productionProbe());

const installRuntime = createInstallRuntime();

export type LimitSource = (leg: CliLegId) => { kind: LimitKind; until: number } | null;

// The usage store lives under the host's state folder, which control.ts knows. It sets the source once.
let limitSource: LimitSource = () => null;

export function setCliLimitSource(source: LimitSource): void {
  limitSource = source;
}

export type UsageReader = (leg: CliLegId, from: number, to: number) => WindowTotals;

// Iris's turn log lives with the usage store, which control.ts creates. Until it is set, no leg has turns.
let usageReader: UsageReader = () => ({ turns: 0, tokens: 0, costUsd: 0 });

export function setCliUsageReader(reader: UsageReader): void {
  usageReader = reader;
}

/** What one command-line leg ran between two times, from Iris's own turn log. */
export function cliIrisUsage(leg: CliLegId, from: number, to: number): WindowTotals {
  return usageReader(leg, from, to);
}

/** The limit a leg is under right now, or null. */
export function cliLimitNow(leg: CliLegId): { kind: LimitKind; until: number } | null {
  return limitSource(leg);
}

let snapshots: ReturnType<typeof createUsageSnapshotStore> | null = null;

/** The meter readings the apps showed while open. Created on first use, so the state folder is read then. */
export function cliSnapshots(): ReturnType<typeof createUsageSnapshotStore> {
  snapshots ??= createUsageSnapshotStore();
  return snapshots;
}

export const cliLegReadiness = createCliLegReadiness({
  status: cliStatusReader,
  signedIn: async (tool) => {
    const entry = CLI_CATALOG.find((e) => e.id === tool.id);
    return entry ? installRuntime.isSignedIn(entry, tool) : false;
  },
  limitedUntil: (leg) => limitSource(leg),
  disconnected: (leg) => isLegDisconnected(leg),
});

export function invalidateCliReadiness(leg?: CliLegId): void {
  cliLegReadiness.invalidate?.(leg);
}

/** Triggers the CLI sign-in flow for a leg and clears its cached readiness state. */
export async function reauthCliLeg(leg: CliLegId): Promise<{ ok: boolean; detail: string }> {
  invalidateCliReadiness(leg);
  const reply = await cliStatusReader();
  const toolId = leg === "codex" ? "cursor" : leg;
  const entry = CLI_CATALOG.find((e) => e.id === toolId);
  const tool = reply.tools.find((t) => t.id === toolId);
  if (!entry || !tool) return { ok: false, detail: `${leg} CLI is not installed.` };
  const open = await installRuntime.openSignIn(entry, tool);
  invalidateCliReadiness(leg);
  return { ok: open.opened, detail: open.message };
}
