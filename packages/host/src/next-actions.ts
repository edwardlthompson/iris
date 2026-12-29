/**
 * Computes 1–3 ranked one-tap next-step suggestions at the end of a turn (UX-06).
 * Returns `[]` ONLY when the repo is completely clean: zero Dependabot alerts,
 * zero open PRs, zero pending/red CI, zero uncommitted files, zero open BUILD_PLAN
 * `[AGENT]` rows, zero unreleased commits, and zero pending proof-receipt items.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type NextAction = {
  id: string;
  label: string;
  prompt: string;
  kind: "primary" | "secondary";
  confirm?: boolean;
};

export type RepoNextState = {
  ciStatus?: "success" | "failure" | "pending" | "none" | undefined;
  openPrs?: Array<{ number: number; title?: string }> | number | undefined;
  openDependabotAlerts?: number | undefined;
  uncommittedFiles?: number | undefined;
  openBuildPlanAgentRows?: number | undefined;
  unreleasedCommits?: number | undefined;
  pendingChecklistItems?: number | undefined;
  editedWithoutTests?: boolean | undefined;
};

/** Pure ranker: returns `[]` when completely clean, else top 1–3 actionable chips. */
export function computeNextActions(state: RepoNextState): NextAction[] {
  const ci = state.ciStatus ?? "none";
  const prCount = Array.isArray(state.openPrs)
    ? state.openPrs.length
    : Math.max(0, state.openPrs ?? 0);
  const firstPr = Array.isArray(state.openPrs) ? state.openPrs[0] : undefined;
  const alerts = Math.max(0, state.openDependabotAlerts ?? 0);
  const dirty = Math.max(0, state.uncommittedFiles ?? 0);
  const bpOpen = Math.max(0, state.openBuildPlanAgentRows ?? 0);
  const unreleased = Math.max(0, state.unreleasedCommits ?? 0);
  const pendingChecks = Math.max(0, state.pendingChecklistItems ?? 0);
  const needTests = Boolean(state.editedWithoutTests);

  const actions: Array<Omit<NextAction, "kind">> = [];

  if (ci === "failure") {
    actions.push({
      id: "fix-ci",
      label: "Fix failing CI",
      prompt:
        "Inspect the failing CI run logs, fix the root cause, push the fix, and verify CI turns green.",
    });
  }
  if (bpOpen > 0 || pendingChecks > 0) {
    const n = bpOpen > 0 ? bpOpen : pendingChecks;
    actions.push({
      id: "continue-plan",
      label: `Continue remaining (${n})`,
      prompt:
        "Continue completing the remaining open items on BUILD_PLAN.md and verify each with tests.",
    });
  }
  if (alerts > 0) {
    actions.push({
      id: "fix-dependabot",
      label: `Fix Dependabot (${alerts})`,
      prompt:
        "Review and resolve the open Dependabot security alerts, update affected lockfiles, and run tests.",
    });
  }
  if (prCount > 0) {
    const prLabel = firstPr ? `Review PR #${firstPr.number}` : `Review PRs (${prCount})`;
    const prPrompt = firstPr
      ? `Review PR #${firstPr.number}${firstPr.title ? ` (${firstPr.title})` : ""}, check CI status, and summarize whether it is safe to merge.`
      : "Review all open pull requests, check CI status, and summarize next steps.";
    actions.push({
      id: "review-pr",
      label: prLabel,
      prompt: prPrompt,
      confirm: false,
    });
  }
  if (dirty > 0) {
    actions.push({
      id: "commit-push",
      label: `Commit & push (${dirty})`,
      prompt:
        "Review uncommitted changes, run tests/lint/typecheck, commit with a Conventional Commit message, and push.",
      confirm: true,
    });
  }
  if (ci === "pending") {
    actions.push({
      id: "watch-ci",
      label: "Watch CI",
      prompt: "Watch the pending CI checks until completion and fix any failures automatically.",
    });
  }
  if (ci !== "failure" && ci !== "pending" && dirty === 0 && unreleased > 0) {
    actions.push({
      id: "cut-release",
      label: `Cut release (${unreleased})`,
      prompt: "Verify tests and CI are green, then cut and publish the next release.",
      confirm: true,
    });
  }
  if (needTests && dirty > 0) {
    actions.push({
      id: "run-checks",
      label: "Run tests & lint",
      prompt:
        "Run the test suite, lint, and typecheck on the changes just made and report any failures.",
    });
  }

  return actions.slice(0, 3).map((a, idx) => ({
    ...a,
    kind: idx === 0 ? "primary" : "secondary",
  }));
}

/** Count open `[AGENT]` rows in the active lanes of BUILD_PLAN.md (excludes Backlog paused `⏸` and blocked `❌`). */
export function countOpenBuildPlanAgentRows(repoDir: string): number {
  const file = join(repoDir, "BUILD_PLAN.md");
  if (!existsSync(file)) return 0;
  try {
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    return lines.filter((l) => /^\s*-\s*🔲\s*\[AGENT\]/.test(l)).length;
  } catch {
    return 0;
  }
}

/** One git call, asynchronous, with a short timeout. Resolves to null when git fails or is slow. */
async function safeGit(repoDir: string, args: string[], timeout = 1500): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd: repoDir,
      encoding: "utf8",
      timeout,
      windowsHide: true,
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

/** Collect fast local repo state. Git runs asynchronously, so the host's event loop is never held; GitHub is not asked. */
export async function collectLocalNextState(
  repoDir: string,
  extra: Partial<RepoNextState> = {},
): Promise<RepoNextState> {
  const statusOut = await safeGit(repoDir, ["status", "--porcelain"]);
  const uncommittedFiles = statusOut ? statusOut.split(/\r?\n/).filter(Boolean).length : 0;
  let unreleasedCommits = 0;
  const tag = await safeGit(repoDir, ["describe", "--tags", "--abbrev=0"]);
  if (tag) {
    const countStr = await safeGit(repoDir, ["rev-list", `${tag}..HEAD`, "--count"]);
    const n = Number.parseInt(countStr || "0", 10);
    if (Number.isFinite(n) && n > 0) unreleasedCommits = n;
  }
  return {
    uncommittedFiles,
    openBuildPlanAgentRows: countOpenBuildPlanAgentRows(repoDir),
    unreleasedCommits,
    ...extra,
  };
}

/** One `gh` call, asynchronous, 2 s at most. Resolves to null when gh is missing, offline or not allowed. */
async function ghOutput(repoDir: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      cwd: repoDir,
      encoding: "utf8",
      timeout: 2000,
      windowsHide: true,
    });
    return stdout;
  } catch {
    return null;
  }
}

/** The three GitHub reads, run in parallel. Each part that fails is left out. */
async function fetchGhState(repoDir: string): Promise<Partial<RepoNextState>> {
  const [prs, alerts, runs] = await Promise.all([
    ghOutput(repoDir, ["pr", "list", "--state", "open", "--limit", "10", "--json", "number,title"]),
    ghOutput(repoDir, [
      "api",
      "repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100",
      "--jq",
      "length",
    ]),
    ghOutput(repoDir, ["run", "list", "--limit", "5", "--json", "status,conclusion"]),
  ]);
  const state: Partial<RepoNextState> = {};
  if (prs !== null) {
    try {
      state.openPrs = JSON.parse(prs || "[]");
    } catch {
      /* unreadable output: openPrs stays unset */
    }
  }
  if (alerts !== null) {
    const n = Number.parseInt(alerts.trim(), 10);
    if (Number.isFinite(n)) state.openDependabotAlerts = n;
  }
  if (runs !== null) {
    try {
      const list = JSON.parse(runs || "[]") as Array<{ status?: string; conclusion?: string }>;
      if (list.some((r) => r.status === "in_progress" || r.status === "queued"))
        state.ciStatus = "pending";
      else if (list.some((r) => r.conclusion === "failure")) state.ciStatus = "failure";
      else if (list.length > 0) state.ciStatus = "success";
    } catch {
      /* unreadable output: ciStatus stays unset */
    }
  }
  return state;
}

let ghCache: { repoDir: string; at: number; state: Partial<RepoNextState> } | null = null;
let ghPending: { repoDir: string; promise: Promise<Partial<RepoNextState>> } | null = null;

/**
 * GitHub state for the next-step list (`gh` CLI, cached 60 s per repo). A call made while a fetch is running shares
 * that fetch. Never throws.
 */
export async function collectCachedGhNextState(
  repoDir: string,
  now = Date.now(),
): Promise<Partial<RepoNextState>> {
  if (ghCache && ghCache.repoDir === repoDir && now - ghCache.at < 60_000) return ghCache.state;
  if (ghPending && ghPending.repoDir === repoDir) return ghPending.promise;
  const promise = fetchGhState(repoDir).then((state) => {
    ghCache = { repoDir, at: Date.now(), state };
    if (ghPending?.promise === promise) ghPending = null;
    return state;
  });
  ghPending = { repoDir, promise };
  return promise;
}

/** The next-step list for a turn's end. Runs off the main thread: git and gh are asynchronous. */
export async function buildTurnNextActions(
  repoDir: string,
  extra: Partial<RepoNextState> = {},
  { includeGh = true }: { includeGh?: boolean } = {},
): Promise<NextAction[]> {
  const local = await collectLocalNextState(repoDir, extra);
  const gh = includeGh ? await collectCachedGhNextState(repoDir) : {};
  return computeNextActions({ ...local, ...gh });
}
