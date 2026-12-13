import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { promisify } from "node:util";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { runPostEditDiagnostics } from "./pool-diagnostics.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export interface AtomicFileOp {
  path: string;
  target?: string;
  replacement: string;
  startLine?: number;
  endLine?: number;
}

/** Replace an inclusive 1-based line range `[startLine, endLine]` in a locked file. */
export function editFileLineRange(
  relPath: string,
  startLine: number,
  endLine: number,
  replacement: string,
  root = lockedRepo().path,
): string {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!existsSync(loc.abs)) return `File not found: ${loc.clean}`;
  const raw = readFileSync(loc.abs, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  const s = Math.max(1, Math.floor(startLine));
  const e = Math.min(lines.length, Math.floor(endLine));
  if (s > e || s > lines.length)
    return `Invalid line range ${startLine}..${endLine} (file has ${lines.length} lines).`;
  const repLines = replacement.replace(/\r\n/g, "\n").split("\n");
  lines.splice(s - 1, e - s + 1, ...repLines);
  writeFileSync(loc.abs, lines.join(eol), "utf8");
  return `Replaced lines ${s}-${e} in ${loc.clean}.`;
}

/** Apply cross-file edits atomically: if any file fails to match, roll back all prior files. */
export async function atomicCrossFileEdit(
  ops: AtomicFileOp[],
  root = lockedRepo().path,
): Promise<{ ok: boolean; message: string }> {
  if (!Array.isArray(ops) || !ops.length) return { ok: false, message: "No edits provided." };
  const backups = new Map<string, string>();
  const rollback = () => {
    for (const [abs, prev] of backups.entries()) {
      try {
        writeFileSync(abs, prev, "utf8");
      } catch {
        /* ignore */
      }
    }
  };
  try {
    for (const op of ops) {
      const loc = resolveLockedPath(op.path, root);
      if (!loc || !existsSync(loc.abs)) {
        rollback();
        return { ok: false, message: `Atomic rollback: file not found (${op.path}).` };
      }
      if (!backups.has(loc.abs)) backups.set(loc.abs, readFileSync(loc.abs, "utf8"));
      if (op.startLine != null && op.endLine != null) {
        const res = editFileLineRange(op.path, op.startLine, op.endLine, op.replacement, root);
        if (!res.startsWith("Replaced")) {
          rollback();
          return { ok: false, message: `Atomic rollback: ${res}` };
        }
      } else {
        const src = readFileSync(loc.abs, "utf8");
        const target = String(op.target || "");
        if (!target || !src.includes(target)) {
          rollback();
          return { ok: false, message: `Atomic rollback: target not found in ${loc.clean}.` };
        }
        writeFileSync(loc.abs, src.replace(target, op.replacement), "utf8");
      }
    }
    const firstEdited = [...backups.keys()][0];
    const diag = firstEdited
      ? await runPostEditDiagnostics(relative(root, firstEdited), firstEdited, root).catch(() => "")
      : "";
    return {
      ok: true,
      message: `Applied ${ops.length} atomic edit(s) across ${backups.size} file(s).${diag ? `\n${diag}` : ""}`,
    };
  } catch (err) {
    rollback();
    return {
      ok: false,
      message: `Atomic rollback: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/** Git commit, PR creation, and merge-conflict helpers inside the locked repo. */
export async function runGitHelper(
  action: "commit" | "create_pr" | "conflicts",
  opts: { message?: string; title?: string; body?: string; files?: string[] } = {},
  root = lockedRepo().path,
): Promise<string> {
  if (action === "conflicts") {
    const res = await execFileAsync("git", ["diff", "--name-only", "--diff-filter=U"], {
      cwd: root,
      windowsHide: true,
    }).catch(() => null);
    const list = (res?.stdout || "").trim();
    return list ? `Conflicted files:\n${list}` : "No unmerged git conflicts detected.";
  }
  if (action === "commit") {
    const msg = String(opts.message || "").trim();
    if (!msg) return "Rejected: commit message required.";
    const addArgs = opts.files?.length ? ["add", "--", ...opts.files] : ["add", "-A"];
    await execFileAsync("git", addArgs, { cwd: root, windowsHide: true });
    const { stdout } = await execFileAsync("git", ["commit", "-m", msg], {
      cwd: root,
      windowsHide: true,
    });
    return stdout.trim() || "Committed.";
  }
  if (action === "create_pr") {
    const title = String(opts.title || "").trim() || "Iris automated changes";
    const body = String(opts.body || "").trim() || "Created via Iris.";
    const { stdout } = await execFileAsync(
      "gh",
      ["pr", "create", "--title", title, "--body", body],
      {
        cwd: root,
        windowsHide: true,
      },
    );
    return stdout.trim();
  }
  return `Unknown git_helper action: ${String(action)}`;
}

/** Auto-commit verified edits with a Conventional Commit message (`[iris-auto]`). */
export async function autoCommitVerifiedEdit(
  root = lockedRepo().path,
  summary = "chore: verified Iris edit",
): Promise<{ ok: boolean; message: string }> {
  try {
    await execFileAsync("git", ["add", "-A"], { cwd: root, windowsHide: true });
    const { stdout } = await execFileAsync("git", ["commit", "-m", `${summary} [iris-auto]`], {
      cwd: root,
      windowsHide: true,
    });
    return { ok: true, message: stdout.trim() || "Auto-committed verified edits." };
  } catch (err) {
    return {
      ok: false,
      message: `Auto-commit skipped: ${err instanceof Error ? err.message : String(err)}`.slice(
        0,
        200,
      ),
    };
  }
}

/** Revert the latest HEAD commit cleanly (`git revert --no-edit HEAD`) for 1-tap `/undo`. */
export async function undoLastIrisCommit(
  root = lockedRepo().path,
): Promise<{ ok: boolean; message: string }> {
  try {
    const { stdout } = await execFileAsync("git", ["revert", "--no-edit", "HEAD"], {
      cwd: root,
      windowsHide: true,
    });
    return { ok: true, message: stdout.trim() || "Reverted latest commit." };
  } catch (err) {
    return {
      ok: false,
      message: `Undo failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200),
    };
  }
}
