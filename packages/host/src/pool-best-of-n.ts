import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { withTempWorktree } from "./pool-worktree.js";

const execFileAsync = promisify(execFile);

export interface CandidateResult {
  model: string;
  text: string;
  diff: string;
  testsPassed: boolean;
  testOutput: string;
  durationMs: number;
}

/** Pick a distinct frontier reviewer model different from `authorModel`. */
export function pickAdversarialReviewer(authorModel: string): string {
  const pool = [
    "venice/claude-opus-5-5",
    "venice/openai-gpt-62-astra-pro",
    "venice/gemini-4-neon",
    "venice/deepseek-v4-pro",
  ];
  return pool.find((m) => m !== authorModel) ?? pool[0]!;
}

/** Run an adversarial cross-model review over `diff` using `callReviewer`. */
export async function runAdversarialReview(opts: {
  authorModel: string;
  diff: string;
  callReviewer: (model: string, prompt: string) => Promise<string>;
}): Promise<{ reviewerModel: string; findings: string; approved: boolean }> {
  const reviewerModel = pickAdversarialReviewer(opts.authorModel);
  if (!opts.diff.trim()) {
    return { reviewerModel, findings: "LGTM (empty diff).", approved: true };
  }
  const prompt =
    "You are an adversarial senior code reviewer. Inspect the git diff below strictly for bugs, security issues, race conditions, broken types, or missing edge cases. Be concise. Start with `APPROVED:` if safe, or `ISSUES:` with bullet points.\n\n```diff\n" +
    opts.diff.slice(0, 12_000) +
    "\n```";
  const findings = (await opts.callReviewer(reviewerModel, prompt)).trim();
  return {
    reviewerModel,
    findings,
    approved: /^APPROVED:/i.test(findings) || /\bLGTM\b/i.test(findings),
  };
}

/** Race N models on isolated git worktrees and pick the winner that passes tests fastest with minimal diff. */
export async function runBestOfNRace(opts: {
  repoRoot: string;
  models: string[];
  prompt: string;
  testCommand?: string;
  runCandidate: (model: string, worktreePath: string) => Promise<{ text: string }>;
}): Promise<{ winner: CandidateResult | null; candidates: CandidateResult[] }> {
  const racers = opts.models.slice(0, 3);
  const candidates = await Promise.all(
    racers.map(async (model): Promise<CandidateResult> => {
      const t0 = Date.now();
      const wt = await withTempWorktree(async (wtPath) => {
        const res = await opts.runCandidate(model, wtPath).catch((err) => ({
          text: `Error: ${err instanceof Error ? err.message : String(err)}`,
        }));
        let testsPassed = true;
        let testOutput = "";
        if (opts.testCommand) {
          try {
            const tr = await execFileAsync(opts.testCommand, {
              cwd: wtPath,
              shell: true,
              windowsHide: true,
              timeout: 60_000,
            });
            testOutput = (tr.stdout || "").slice(-1500);
          } catch (err) {
            testsPassed = false;
            testOutput = String(err instanceof Error ? err.message : err).slice(-1500);
          }
        }
        return { text: res.text, testsPassed, testOutput };
      }, opts.repoRoot);
      return {
        model,
        text: wt.result.text,
        diff: wt.diff,
        testsPassed: wt.result.testsPassed,
        testOutput: wt.result.testOutput,
        durationMs: Date.now() - t0,
      };
    }),
  );
  const sorted = [...candidates].sort((a, b) => {
    if (a.testsPassed !== b.testsPassed) return a.testsPassed ? -1 : 1;
    const aHasDiff = a.diff.trim().length > 0 ? 1 : 0;
    const bHasDiff = b.diff.trim().length > 0 ? 1 : 0;
    if (aHasDiff !== bHasDiff) return bHasDiff - aHasDiff;
    return a.durationMs - b.durationMs;
  });
  return { winner: sorted[0] ?? null, candidates };
}
