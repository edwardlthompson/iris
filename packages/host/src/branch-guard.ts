/**
 * Protected-branch push guard preventing bots from pushing directly to protected branches (S93-11 / brief S92-11).
 * Pattern adapted from jpbaking/agent-guardrails (0BSD, commit b024fee164d9b2f3b26ac3423285454ad8cd2c7f; see NOTICE).
 */

export const DEFAULT_PROTECTED_BRANCHES: readonly string[] = Object.freeze([
  "main",
  "master",
  "production",
  "prod",
  "release/*",
]);

export type BranchGuardResult =
  { allowed: true; branch: string | null } | { allowed: false; branch: string; reason: string };

function normalizeBranch(raw: string): string {
  return raw
    .trim()
    .replace(/^refs\/heads\//, "")
    .replace(/^\+/, "");
}

/** True when `branch` matches an exact name or `prefix/*` pattern in `patterns`. */
export function isProtectedBranch(
  branch: string,
  patterns: readonly string[] = DEFAULT_PROTECTED_BRANCHES,
): boolean {
  const clean = normalizeBranch(branch);
  if (!clean) return false;
  return patterns.some((pattern) => {
    const p = normalizeBranch(pattern);
    if (p.endsWith("/*")) return clean.startsWith(p.slice(0, -1));
    return clean === p;
  });
}

function extractPushTargetBranch(command: string, currentBranch?: string): string | null {
  const trimmed = command.trim();
  const match = /(?:^|[;&|]\s*)git\s+(?:-C\s+\S+\s+)?push\b(.*)$/i.exec(trimmed);
  if (!match) return null;
  const rest = (match[1] ?? "").trim().split(/\s+/).filter(Boolean);
  const positional = rest.filter((tok) => !tok.startsWith("-"));
  // `git push` or `git push origin` pushes the current branch.
  if (positional.length <= 1) return currentBranch ? normalizeBranch(currentBranch) : null;
  const refspec = positional[1]!;
  const dst = refspec.includes(":") ? refspec.split(":").pop()! : refspec;
  return normalizeBranch(dst === "HEAD" ? (currentBranch ?? "HEAD") : dst);
}

/** Refuses bot pushes targeting protected branches (e.g. `main`, `master`, `release/*`). */
export function checkBotBranchPush(input: {
  branch?: string;
  command?: string;
  protectedBranches?: readonly string[];
}): BranchGuardResult {
  const patterns = input.protectedBranches ?? DEFAULT_PROTECTED_BRANCHES;
  const fromCmd = input.command ? extractPushTargetBranch(input.command, input.branch) : null;
  const target = fromCmd ?? (input.branch ? normalizeBranch(input.branch) : null);

  if (target && isProtectedBranch(target, patterns)) {
    return {
      allowed: false,
      branch: target,
      reason: `Refused: bots cannot push directly to protected branch "${target}". Use a sprint or feature branch instead.`,
    };
  }
  return { allowed: true, branch: target };
}
