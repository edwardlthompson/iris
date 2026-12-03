import type { RepoSignals } from "@iris/router";

/** One changed file as `git diff --numstat` reports it: "-" counts (binary files) read as zero lines. */
export type ChangeCount = { name: string; add: string; del: string };

function linesOf(count: string): number {
  const n = Number.parseInt(count, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Stage 1's repo input: the changed file names plus the pending diff's size in lines and files. */
export function repoSignalsFrom(changes: ReadonlyArray<ChangeCount>): RepoSignals {
  const diffLines = changes.reduce((sum, c) => sum + linesOf(c.add) + linesOf(c.del), 0);
  return {
    files: changes.map((c) => c.name),
    diffLines,
    diffFileCount: changes.length,
  };
}
