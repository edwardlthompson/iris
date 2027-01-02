import { runPoolTurn } from "./pool-runtime.js";
import { withTempWorktree } from "./pool-worktree.js";
import type { ApprovalLevel } from "./approval-ladder.js";

/** Run a scheduled repo task inside an isolated temporary git worktree and return text + diff. */
export async function runScheduledRepoWorktree(opts: {
  prompt: string;
  modelId: string;
  repoPath: string;
  approval: ApprovalLevel;
  chatKey: string;
  /** A CI fix turn: a push asks at every level, Turbo included, and the run holds it (FU-01). */
  pushGate?: boolean | undefined;
}): Promise<{
  text: string;
  model: string;
  costUsd: number;
  diff: string;
  steps: number;
}> {
  const wt = await withTempWorktree(
    (wtPath) =>
      runPoolTurn(opts.prompt, opts.modelId, {
        turbo: opts.approval === "turbo",
        approval: opts.approval,
        onApproval: async () => false,
        holdForApproval: true,
        pushGate: opts.pushGate,
        chatOnly: false,
        cwd: wtPath,
        chatKey: opts.chatKey,
      }),
    opts.repoPath,
  );
  const diffBlock = wt.diff ? `\n\n\`\`\`diff\n${wt.diff.slice(0, 6000)}\n\`\`\`` : "";
  return {
    text: `${wt.result.text}${diffBlock}`,
    model: wt.result.model,
    costUsd: wt.result.usage.costUsd,
    diff: wt.diff,
    steps: wt.result.steps.length,
  };
}
