import { appendRepoMemory, readRepoMemory } from "./repo-memory.js";

const VERIFY_CMD_RE = /^(?:pnpm|npm|npx|pytest|uv|ruff|cargo|vitest|eslint|cap)\b/;

/**
 * Automatically distill verified test/lint/build commands into repo memory when a turn
 * succeeds, so future runs know the exact verification command on step 1.
 */
export function distillPlaybookLesson(
  steps: string[],
  modifiedPaths: string[],
  root: string,
): string | null {
  if (!modifiedPaths.length) return null;
  const cmdSteps = steps.filter(
    (s) => s.startsWith("propose_command:") || s.startsWith("auto_verify:"),
  );
  const lastCmd = cmdSteps[cmdSteps.length - 1];
  if (!lastCmd) return null;
  const cmd = lastCmd.replace(/^(?:propose_command|auto_verify):\s*/, "").trim();
  if (!cmd || !VERIFY_CMD_RE.test(cmd)) return null;

  const pkgPrefix = modifiedPaths[0]?.split("/").slice(0, 2).join("/") || ".";
  const lesson = `Verified check for ${pkgPrefix}: \`${cmd.slice(0, 120)}\``;
  const existing = readRepoMemory(root);
  if (existing.includes(cmd.slice(0, 60))) return null;
  appendRepoMemory(root, lesson);
  return lesson;
}
