import { CLI_CATALOG, type CliCatalogEntry, type CliToolId } from "./cli-setup-catalog.js";
import { versionAtLeast, type CliToolStatus } from "./cli-setup.js";

/**
 * The "Install all" plan and its runner. Each step is checked by the computer after it runs, so a
 * step only counts as done when the tool can be seen working. The functions here only decide and
 * sequence; the real work (running installers, opening sign-in windows, talking ACP) is passed in.
 */
export type InstallKind = "install" | "sign-in" | "self-check";
export type PlannedStep = { tool: CliToolId; kind: InstallKind; label: string };
export type StepState = "running" | "waiting" | "ok" | "failed";
export type ProgressEvent = {
  type: "cli_progress";
  tool: CliToolId;
  kind: InstallKind;
  state: StepState;
  message: string;
};
export type StepResult = { tool: CliToolId; kind: InstallKind; ok: boolean; message: string };

export type InstallDeps = {
  /** A fresh check of one tool, not the cached one, so a new install shows at once. */
  probe(id: CliToolId): Promise<CliToolStatus>;
  install(entry: CliCatalogEntry): Promise<{ exitCode: number | null; tail: string }>;
  /** True when signed in, false when signed out, null when the check did not finish (not an answer). */
  isSignedIn(entry: CliCatalogEntry, status: CliToolStatus): Promise<boolean | null>;
  openSignIn(
    entry: CliCatalogEntry,
    status: CliToolStatus,
  ): Promise<{ opened: boolean; message: string }>;
  acpCheck(entry: CliCatalogEntry, status: CliToolStatus): Promise<{ ok: boolean; detail: string }>;
  sleep(ms: number): Promise<void>;
  now(): number;
  signInTimeoutMs?: number;
  signInPollMs?: number;
};

/** The steps for the tools asked for. Installed tools skip the install step. */
export function planInstallAll(
  tools: readonly CliToolStatus[],
  ids: readonly CliToolId[],
  entries: readonly CliCatalogEntry[] = CLI_CATALOG,
): PlannedStep[] {
  const steps: PlannedStep[] = [];
  for (const entry of entries) {
    if (!ids.includes(entry.id)) continue;
    const status = tools.find((t) => t.id === entry.id);
    if (!status?.installed)
      steps.push({ tool: entry.id, kind: "install", label: `Install ${entry.name}` });
    if (entry.signInArgs && entry.signInCheck) {
      steps.push({ tool: entry.id, kind: "sign-in", label: `Sign in to ${entry.name}` });
    }
    if (entry.acp)
      steps.push({
        tool: entry.id,
        kind: "self-check",
        label: `Check ${entry.name} works with Iris`,
      });
  }
  return steps;
}

/** Runs the steps in order. If a tool's install fails, its later steps are skipped and reported as such. */
export async function runInstallSteps(
  steps: readonly PlannedStep[],
  deps: InstallDeps,
  emit: (event: ProgressEvent) => void,
  entries: readonly CliCatalogEntry[] = CLI_CATALOG,
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const blocked = new Set<CliToolId>();
  for (const step of steps) {
    const entry = entries.find((e) => e.id === step.tool);
    if (!entry) {
      results.push(report(emit, step, false, "This tool is not in the catalog."));
      continue;
    }
    if (blocked.has(step.tool)) {
      results.push(report(emit, step, false, "Skipped: the install did not finish."));
      continue;
    }
    const result = await runOne(step, entry, deps, emit);
    results.push(result);
    if (!result.ok && step.kind === "install") blocked.add(step.tool);
  }
  return results;
}

function report(
  emit: (event: ProgressEvent) => void,
  step: PlannedStep,
  ok: boolean,
  message: string,
  state?: StepState,
): StepResult {
  emit({
    type: "cli_progress",
    tool: step.tool,
    kind: step.kind,
    state: state ?? (ok ? "ok" : "failed"),
    message,
  });
  return { tool: step.tool, kind: step.kind, ok, message };
}

async function runOne(
  step: PlannedStep,
  entry: CliCatalogEntry,
  deps: InstallDeps,
  emit: (event: ProgressEvent) => void,
): Promise<StepResult> {
  emit({
    type: "cli_progress",
    tool: step.tool,
    kind: step.kind,
    state: "running",
    message: step.label,
  });

  if (step.kind === "install") {
    const out = await deps.install(entry);
    const after = await deps.probe(entry.id);
    if (after.installed) {
      return report(emit, step, true, `Installed${after.version ? ` (${after.version})` : ""}.`);
    }
    const tail = out.tail.trim().split(/\r?\n/).slice(-3).join(" ").slice(0, 240);
    return report(emit, step, false, `The install did not finish${tail ? `: ${tail}` : "."}`);
  }

  if (step.kind === "sign-in") {
    const status = await deps.probe(entry.id);
    if (!status.installed) return report(emit, step, false, "Install it first.");
    if (entry.minVersion && !versionAtLeast(status.version, entry.minVersion)) {
      return report(
        emit,
        step,
        false,
        `Update ${entry.name} to ${entry.minVersion} or newer, then try again.`,
      );
    }
    if (await deps.isSignedIn(entry, status)) return report(emit, step, true, "Already signed in.");
    const opened = await deps.openSignIn(entry, status);
    if (!opened.opened) return report(emit, step, false, opened.message);
    emit({
      type: "cli_progress",
      tool: step.tool,
      kind: step.kind,
      state: "waiting",
      message: `${opened.message} Finish the sign-in in that window.`,
    });
    const timeout = deps.signInTimeoutMs ?? 300_000;
    const every = deps.signInPollMs ?? 5_000;
    const started = deps.now();
    while (deps.now() - started < timeout) {
      await deps.sleep(every);
      if (await deps.isSignedIn(entry, status)) return report(emit, step, true, "Signed in.");
    }
    return report(emit, step, false, "Sign-in did not finish in time. Press Sign in to try again.");
  }

  const status = await deps.probe(entry.id);
  if (!status.installed) return report(emit, step, false, "Install it first.");
  const check = await deps.acpCheck(entry, status);
  return report(
    emit,
    step,
    check.ok,
    check.ok
      ? `Iris can talk to ${entry.name} (${check.detail}).`
      : `Iris could not talk to ${entry.name}: ${check.detail}`,
  );
}
