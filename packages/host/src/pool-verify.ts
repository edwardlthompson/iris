import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { runBrowserAction } from "./pool-browser.js";
import { runLockedCommand } from "./pool-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const FRONTEND_FILE_RE = /\.(html|css|scss|jsx|tsx|vue|svelte|js|mjs)$/i;

export function hasFrontendEdits(changedPaths: string[]): boolean {
  return changedPaths.some(
    (p) =>
      FRONTEND_FILE_RE.test(p) &&
      /(?:apps|www|src|web|public|components)\//i.test(p.replace(/\\/g, "/")),
  );
}

function readScript(absRoot: string, name: string): string | null {
  try {
    const pkg = JSON.parse(readFileSync(join(absRoot, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    return pkg.scripts?.[name] ?? null;
  } catch {
    return null;
  }
}

/**
 * `pnpm typecheck` may run `tsc -b`, which writes build output into dist. A repo with no typecheck script keeps the
 * long-standing default. A script that emits is not run: use a no-emit tsc against a root tsconfig, or nothing.
 */
function safeTypecheck(absRoot: string): string | null {
  const script = readScript(absRoot, "typecheck");
  if (script === null || /--noEmit\b/.test(script)) return "pnpm typecheck";
  return existsSync(join(absRoot, "tsconfig.json")) ? "npx tsc --noEmit -p tsconfig.json" : null;
}

/** Pick a fast scoped verification command matching the modified files, or null if only docs/text changed. */
export function detectFastVerifyCommand(
  changedPaths: string[],
  root = lockedRepo().path,
): string | null {
  const absRoot = resolve(root);
  const codeFiles = changedPaths.filter((p) => /\.(ts|tsx|mts|cts|js|mjs|cjs)$/i.test(p));
  const hasTs = codeFiles.some((p) => /\.(ts|tsx|mts|cts)$/i.test(p));
  const hasPy = changedPaths.some((p) => /\.py$/i.test(p));
  const hasRs = changedPaths.some((p) => /\.rs$/i.test(p));
  if (codeFiles.length && existsSync(join(absRoot, "package.json"))) {
    const safeFiles = codeFiles
      .slice(0, 8)
      .map((f) => `"${f.replace(/"/g, "")}"`)
      .join(" ");
    const eslint =
      existsSync(join(absRoot, "node_modules/.bin/eslint")) ||
      existsSync(join(absRoot, "node_modules/.bin/eslint.cmd"));
    const typecheck = hasTs ? safeTypecheck(absRoot) : null;
    if (eslint)
      return typecheck ? `npx eslint ${safeFiles} && ${typecheck}` : `npx eslint ${safeFiles}`;
    if (hasTs) return typecheck;
    return "pnpm lint";
  }
  if (hasPy) return "ruff check .";
  if (hasRs && existsSync(join(absRoot, "Cargo.toml"))) return "cargo check";
  return null;
}

/** Run the auto-verification command (and optional UI screenshot check for frontend edits) inside the locked repo. */
export async function runAutoVerify(
  changedPaths: string[],
  root = lockedRepo().path,
  opts?: { verifyUrl?: string },
): Promise<{
  ran: boolean;
  ok: boolean;
  command: string | null;
  output: string;
  screenshotPath?: string;
}> {
  const cmd = detectFastVerifyCommand(changedPaths, root);
  let ran = false;
  let ok = true;
  let output = "";
  if (cmd) {
    output = await runLockedCommand(cmd, root, { turbo: true });
    ran = true;
    ok = !output.startsWith("Command failed:") && !output.startsWith("Rejected:");
  }
  const verifyUrl = opts?.verifyUrl || process.env.IRIS_VERIFY_URL || "";
  let screenshotPath: string | undefined;
  if (ok && verifyUrl && hasFrontendEdits(changedPaths)) {
    const uiRes = await runBrowserAction({ action: "verify_ui", url: verifyUrl }).catch(() => null);
    if (uiRes) {
      ran = true;
      const m = uiRes.match(/([A-Za-z]:\\[^\s]+\.png|\/[^\s]+\.png)/);
      if (m) screenshotPath = m[1];
      output = `${output}\n[verify_ui] ${uiRes}`.trim();
    }
  }
  return {
    ran,
    ok,
    command: cmd || (screenshotPath ? "verify_ui" : null),
    output,
    ...(screenshotPath ? { screenshotPath } : {}),
  };
}
