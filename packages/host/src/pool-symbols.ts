import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

const COMMENT_LINE_RE = /^\s*(?:\/\/|\/\*|\*|#)/;

/**
 * AST-style symbol reference finder using word-boundary git grep, separating likely
 * definitions from call sites/imports and filtering out pure comment lines.
 */
export async function findReferencesInRepo(
  symbol: string,
  relPath?: string,
  root = lockedRepo().path,
): Promise<string> {
  const sym = String(symbol || "")
    .trim()
    .replace(/[^A-Za-z0-9_$.]/g, "");
  if (!sym) return "Rejected: symbol name cannot be empty.";
  const escaped = sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const args = ["grep", "-n", "-I", "--untracked", "-E", "--max-count=25", `\\b${escaped}\\b`];
  if (relPath && relPath.trim() && relPath.trim() !== ".") {
    const loc = resolveLockedPath(relPath, root);
    if (!loc) return "Rejected: search path must stay inside the locked repo.";
    args.push("--", loc.clean);
  }
  let stdout = "";
  try {
    ({ stdout } = await execFileAsync("git", args, {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 15_000,
      maxBuffer: 1_000_000,
    }));
  } catch (err) {
    const e = err as { code?: number };
    if (e.code === 1) return `(no references found for ${sym})`;
    return `Reference search failed: ${err instanceof Error ? err.message : String(err)}`.slice(
      0,
      400,
    );
  }

  const defs: string[] = [];
  const refs: string[] = [];
  for (const raw of stdout.trim().split(/\r?\n/)) {
    const m = /^([^:]+:\d+):(.*)$/.exec(raw);
    if (!m) continue;
    const loc = m[1]!;
    const code = m[2]!;
    if (COMMENT_LINE_RE.test(code)) continue;
    const isDef = new RegExp(
      `\\b(?:function|class|const|let|var|type|interface|enum|def|fn|struct)\\s+${escaped}\\b`,
    ).test(code);
    if (isDef) defs.push(`${loc}: ${code.trim()}`);
    else refs.push(`${loc}: ${code.trim()}`);
  }
  if (!defs.length && !refs.length) return `(no code references found for ${sym})`;
  const out: string[] = [];
  if (defs.length) out.push(`Definitions (${defs.length}):\n${defs.slice(0, 15).join("\n")}`);
  if (refs.length) out.push(`References (${refs.length}):\n${refs.slice(0, 45).join("\n")}`);
  return out.join("\n\n");
}
