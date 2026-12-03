import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { runLockedCommand } from "./pool-tools.js";
import { lockedRepo } from "./workspace-lock.js";

/** Pick a fast verification command matching the modified files, or null if only docs/text changed. */
export function detectFastVerifyCommand(
  changedPaths: string[],
  root = lockedRepo().path,
): string | null {
  const absRoot = resolve(root);
  const hasTs = changedPaths.some((p) => /\.(ts|tsx|mts|cts)$/i.test(p));
  const hasJs = changedPaths.some((p) => /\.(js|mjs|cjs)$/i.test(p));
  const hasPy = changedPaths.some((p) => /\.py$/i.test(p));
  const hasRs = changedPaths.some((p) => /\.rs$/i.test(p));
  if (hasTs && existsSync(join(absRoot, "package.json"))) return "pnpm typecheck";
  if (hasJs && existsSync(join(absRoot, "package.json"))) return "pnpm lint";
  if (hasPy) return "ruff check .";
  if (hasRs && existsSync(join(absRoot, "Cargo.toml"))) return "cargo check";
  return null;
}

/** Run the auto-verification command inside the locked repo and return pass/fail + output. */
export async function runAutoVerify(
  changedPaths: string[],
  root = lockedRepo().path,
): Promise<{ ran: boolean; ok: boolean; command: string | null; output: string }> {
  const cmd = detectFastVerifyCommand(changedPaths, root);
  if (!cmd) return { ran: false, ok: true, command: null, output: "" };
  const output = await runLockedCommand(cmd, root, { turbo: true });
  const ok = !output.startsWith("Command failed:") && !output.startsWith("Rejected:");
  return { ran: true, ok, command: cmd, output };
}
