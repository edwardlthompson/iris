/**
 * Clean-room eval metrics (`pass@k`, `pass^k`) and 6-phase verification loop reporting
 * (inspired by affaan-m/ECC eval-harness and verification-loop).
 */

export type VerificationPhaseName = "build" | "typecheck" | "lint" | "test" | "security" | "diff";

export type VerificationPhaseResult = {
  phase: VerificationPhaseName;
  ok: boolean;
  summary: string;
  skipped?: boolean | undefined;
};

/**
 * Unbiased estimator for `pass@k` (probability at least 1 of k drawn samples succeeds),
 * computed multiplicatively to avoid factorial overflow: `1 - prod_{i=0..k-1} (n-c-i)/(n-i)`.
 */
export function passAtK(n: number, c: number, k: number): number {
  if (n <= 0 || k <= 0 || c <= 0) return 0;
  const effectiveK = Math.min(k, n);
  if (n - c < effectiveK) return 1;
  let failProb = 1;
  for (let i = 0; i < effectiveK; i += 1) {
    failProb *= (n - c - i) / (n - i);
  }
  return Number(Math.max(0, Math.min(1, 1 - failProb)).toFixed(4));
}

/** Empirical `pass^k`: probability all `k` independent trials succeed (`(c/n)^k`). */
export function passAllK(n: number, c: number, k: number): number {
  if (n <= 0 || k <= 0 || c <= 0) return 0;
  if (c >= n) return 1;
  return Number(Math.max(0, Math.min(1, Math.pow(c / n, k))).toFixed(4));
}

/** Summarizes pass rates and reliability metrics across trial boolean vectors per task. */
export function summarizeEvalTrials(
  tasks: ReadonlyArray<{ id: string; trials: readonly boolean[] }>,
  k = 3,
): {
  taskCount: number;
  meanPassAt1: number;
  meanPassAtK: number;
  meanPassAllK: number;
  allPassedTasks: number;
} {
  if (!tasks.length) {
    return { taskCount: 0, meanPassAt1: 0, meanPassAtK: 0, meanPassAllK: 0, allPassedTasks: 0 };
  }
  let p1 = 0;
  let pk = 0;
  let pall = 0;
  let allPassedTasks = 0;
  for (const t of tasks) {
    const n = t.trials.length;
    const c = t.trials.filter(Boolean).length;
    p1 += passAtK(n, c, 1);
    pk += passAtK(n, c, k);
    pall += passAllK(n, c, k);
    if (n > 0 && c === n) allPassedTasks += 1;
  }
  const denom = tasks.length;
  return {
    taskCount: denom,
    meanPassAt1: Number((p1 / denom).toFixed(4)),
    meanPassAtK: Number((pk / denom).toFixed(4)),
    meanPassAllK: Number((pall / denom).toFixed(4)),
    allPassedTasks,
  };
}

/** Formats a 6-phase pre-PR verification loop summary for logs or chat replies. */
export function formatVerificationReport(phases: readonly VerificationPhaseResult[]): {
  ok: boolean;
  text: string;
} {
  const ordered: VerificationPhaseName[] = [
    "build",
    "typecheck",
    "lint",
    "test",
    "security",
    "diff",
  ];
  const byName = new Map(phases.map((p) => [p.phase, p]));
  let ok = true;
  const lines: string[] = [];
  for (const phase of ordered) {
    const res = byName.get(phase);
    if (!res) {
      lines.push(`- [SKIP] ${phase}: not run`);
      continue;
    }
    if (res.skipped) {
      lines.push(`- [SKIP] ${phase}: ${res.summary}`);
      continue;
    }
    if (!res.ok) ok = false;
    lines.push(`- [${res.ok ? "PASS" : "FAIL"}] ${phase}: ${res.summary}`);
  }
  return { ok, text: `Verification: ${ok ? "READY" : "NOT READY"}\n${lines.join("\n")}` };
}
