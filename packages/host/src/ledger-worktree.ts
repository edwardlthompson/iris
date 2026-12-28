/**
 * Ledger row to git branch and worktree lifecycle helper (S93-13 / brief S92-13).
 * Pattern adapted from OrchestratorInc/agent-orchestrator (Apache-2.0, commit 1bed23de28c3837d9c2e8e1a56bde749943e6158; see NOTICE).
 */
import { execFile } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type LedgerWorktreeSpec = {
  rowId: string;
  branch: string;
  worktreePath: string;
};

export type GitRunner = (args: string[], cwd: string) => Promise<string>;

async function defaultGitRunner(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    windowsHide: true,
    timeout: 20_000,
  });
  return stdout.trim();
}

function safeRowSlug(rowId: string): string {
  const slug = rowId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (!slug) throw new Error("Ledger row id cannot be empty when creating a worktree.");
  return slug;
}

/** Computes the deterministic branch and worktree directory for a ledger row. */
export function ledgerWorktreeSpec(
  rowId: string,
  repoRoot: string,
  opts?: { worktreeRoot?: string },
): LedgerWorktreeSpec {
  const slug = safeRowSlug(rowId);
  const absRoot = resolve(repoRoot);
  const wtRoot = resolve(opts?.worktreeRoot ?? join(absRoot, ".iris-worktrees"));
  return {
    rowId,
    branch: `ledger/${slug}`,
    worktreePath: join(wtRoot, slug),
  };
}

/** Creates a branch and linked git worktree named from a ledger row (for `delegate_run`). */
export async function createLedgerWorktree(
  rowId: string,
  repoRoot: string,
  opts?: { baseRef?: string; worktreeRoot?: string; runGit?: GitRunner },
): Promise<LedgerWorktreeSpec> {
  const spec = ledgerWorktreeSpec(rowId, repoRoot, opts);
  const runGit = opts?.runGit ?? defaultGitRunner;
  const absRoot = resolve(repoRoot);
  mkdirSync(dirname(spec.worktreePath), { recursive: true });
  await runGit(
    ["worktree", "add", "-b", spec.branch, spec.worktreePath, opts?.baseRef ?? "HEAD"],
    absRoot,
  );
  return spec;
}

/**
 * Copies gitignored artifacts listed in `.worktreeinclude` (e.g. `.env`, local certs)
 * from `repoRoot` into a freshly created worktree (INSP-16, inspired by `kbwo/ccmanager`).
 */
export function copyWorktreeIncludes(repoRoot: string, worktreePath: string): string[] {
  const manifest = join(resolve(repoRoot), ".worktreeinclude");
  if (!existsSync(manifest)) return [];
  const copied: string[] = [];
  for (const rawLine of readFileSync(manifest, "utf8").split(/\r?\n/)) {
    const rel = rawLine.trim();
    if (!rel || rel.startsWith("#") || rel.includes("..")) continue;
    const src = join(resolve(repoRoot), rel);
    const dst = join(resolve(worktreePath), rel);
    if (!existsSync(src)) continue;
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(src, dst);
    copied.push(rel);
  }
  return copied;
}

export type WorkerRunState = "busy" | "waiting" | "idle";

/** tmux-free worker state classifier matching `kbwo/ccmanager` UI badges (INSP-16). */
export function workerStatusOf(info: {
  running: boolean;
  awaitingApproval?: boolean;
}): WorkerRunState {
  if (info.awaitingApproval) return "waiting";
  return info.running ? "busy" : "idle";
}

/** Removes a ledger row's linked worktree and optional branch (for row delete cascade). */
export async function removeLedgerWorktree(
  spec: Pick<LedgerWorktreeSpec, "branch" | "worktreePath">,
  repoRoot: string,
  opts?: { deleteBranch?: boolean; runGit?: GitRunner },
): Promise<{ worktreeRemoved: boolean; branchDeleted: boolean }> {
  const runGit = opts?.runGit ?? defaultGitRunner;
  const absRoot = resolve(repoRoot);
  let worktreeRemoved = false;
  let branchDeleted = false;
  try {
    await runGit(["worktree", "remove", "--force", spec.worktreePath], absRoot);
    worktreeRemoved = true;
  } catch {
    /* already removed or absent */
  }
  await runGit(["worktree", "prune"], absRoot).catch(() => "");
  if (opts?.deleteBranch !== false) {
    try {
      await runGit(["branch", "-D", spec.branch], absRoot);
      branchDeleted = true;
    } catch {
      /* branch absent */
    }
  }
  return { worktreeRemoved, branchDeleted };
}
