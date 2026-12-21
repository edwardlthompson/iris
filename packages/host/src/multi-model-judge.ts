export type JudgeCandidate = {
  model: string;
  text: string;
  diff?: string;
  changedFiles?: string[];
  testsPassed?: boolean;
  warnings?: number;
};

export type RankedCandidate = JudgeCandidate & {
  score: number;
  rationale: string;
};

/** Score and rank parallel best-of-N worktree candidates by test status, diff minimality, and cleanliness (A-037). */
export function scoreCandidateDiffs(candidates: readonly JudgeCandidate[]): RankedCandidate[] {
  return candidates
    .map((c) => {
      let score = 0;
      const notes: string[] = [];
      if (c.testsPassed === true) {
        score += 100;
        notes.push("tests passed (+100)");
      } else if (c.testsPassed === false) {
        score -= 40;
        notes.push("tests failed (-40)");
      }
      const warnCount = Math.max(0, c.warnings ?? 0);
      if (warnCount > 0) {
        score -= warnCount * 8;
        notes.push(`${warnCount} warning(s) (-${warnCount * 8})`);
      }
      const diffLines = c.diff
        ? c.diff.split(/\r?\n/).filter((l) => /^[+-][^+-]/.test(l)).length
        : 0;
      if (diffLines > 0) {
        const minBonus = Math.max(0, 20 - Math.floor(diffLines / 15));
        score += minBonus;
        notes.push(`${diffLines} changed lines (+${minBonus})`);
      }
      if (c.text.trim().length > 20) {
        score += 5;
        notes.push("clear summary (+5)");
      }
      return { ...c, score, rationale: notes.join(", ") || "baseline" };
    })
    .sort((a, b) => b.score - a.score);
}
