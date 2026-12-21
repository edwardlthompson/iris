import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type DiffHunk = {
  id: string;
  path: string;
  index: number;
  header: string;
  added: number;
  removed: number;
  lines: string[];
  truncated: boolean;
};

type ParsedFile = { path: string; fileHeader: string; hunks: { header: string; body: string[] }[] };

const MAX_LINES = 60;
const MAX_HUNKS = 200;

/** Split `git diff` output into files and hunks. Pure, so it can be unit tested without git. */
export function parseUnifiedDiff(diff: string): ParsedFile[] {
  const files: ParsedFile[] = [];
  let cur: ParsedFile | null = null;
  let hunk: { header: string; body: string[] } | null = null;
  let headerLines: string[] = [];
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("diff --git ")) {
      cur = { path: "", fileHeader: "", hunks: [] };
      files.push(cur);
      hunk = null;
      headerLines = [line];
      continue;
    }
    if (!cur) continue;
    if (!hunk && line.startsWith("@@")) {
      cur.fileHeader = headerLines.join("\n");
      hunk = { header: line, body: [] };
      cur.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      headerLines.push(line);
      if (line.startsWith("+++ ") && line.slice(4).trim() !== "/dev/null") {
        cur.path = line.slice(4).trim().replace(/^b\//, "");
      } else if (line.startsWith("--- ") && !cur.path && line.slice(4).trim() !== "/dev/null") {
        cur.path = line.slice(4).trim().replace(/^a\//, "");
      }
      continue;
    }
    if (line.startsWith("@@")) {
      hunk = { header: line, body: [] };
      cur.hunks.push(hunk);
    } else if (line === "" || /^[ +\\-]/.test(line)) {
      hunk.body.push(line);
    }
  }
  for (const f of files) {
    while (f.hunks.length && f.hunks[f.hunks.length - 1]!.body.at(-1) === "") {
      f.hunks[f.hunks.length - 1]!.body.pop();
    }
  }
  return files.filter((f) => f.path && f.hunks.length);
}

const hunkId = (path: string, header: string, body: string[]) =>
  createHash("sha1")
    .update(`${path}\n${header}\n${body.join("\n")}`)
    .digest("hex")
    .slice(0, 10);

async function gitDiff(root: string, path?: string): Promise<string> {
  const args = [
    "diff",
    "HEAD",
    "--no-color",
    "--no-ext-diff",
    "-U3",
    ...(path ? ["--", path] : []),
  ];
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  } catch {
    // Fallback for repos without HEAD yet.
    try {
      const { stdout } = await execFileAsync(
        "git",
        ["diff", "--no-color", "--no-ext-diff", "-U3", ...(path ? ["--", path] : [])],
        { cwd: resolve(root), windowsHide: true, timeout: 10_000, maxBuffer: 8 * 1024 * 1024 },
      );
      return stdout;
    } catch {
      return "";
    }
  }
}

/** Tracked-file hunks of the locked repo, one card each, for the swipeable diff deck. */
export async function getRepoHunks(root = lockedRepo().path): Promise<DiffHunk[]> {
  const out: DiffHunk[] = [];
  for (const f of parseUnifiedDiff(await gitDiff(root))) {
    f.hunks.forEach((h, index) => {
      if (out.length >= MAX_HUNKS) return;
      out.push({
        id: hunkId(f.path, h.header, h.body),
        path: f.path,
        index,
        header: h.header,
        added: h.body.filter((l) => l.startsWith("+")).length,
        removed: h.body.filter((l) => l.startsWith("-")).length,
        lines: h.body.slice(0, MAX_LINES),
        truncated: h.body.length > MAX_LINES,
      });
    });
  }
  return out;
}

function applyReverse(patch: string, cwd: string): Promise<void> {
  return new Promise((res, rej) => {
    const child = execFile(
      "git",
      ["apply", "-R", "--recount", "--whitespace=nowarn", "-"],
      { cwd, windowsHide: true, timeout: 10_000 },
      (err, _out, stderr) => (err ? rej(new Error(String(stderr || err.message))) : res()),
    );
    child.stdin?.end(patch);
  });
}

/** Revert one hunk (by id) of one tracked file, leaving the file's other hunks in place. */
export async function revertRepoHunk(
  relPath: string,
  id: string,
  root = lockedRepo().path,
): Promise<{ ok: boolean; message: string }> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return { ok: false, message: "Rejected: invalid repo file path." };
  const file = parseUnifiedDiff(await gitDiff(root, loc.clean)).find((f) => f.path === loc.clean);
  const hunk = file?.hunks.find((h) => hunkId(file.path, h.header, h.body) === id);
  if (!file || !hunk) return { ok: false, message: "That change moved on. Reopen the diff deck." };
  try {
    await applyReverse(
      `${file.fileHeader}\n${hunk.header}\n${hunk.body.join("\n")}\n`,
      resolve(root),
    );
    return { ok: true, message: `Reverted a change in ${loc.clean}` };
  } catch (err) {
    return {
      ok: false,
      message: `Revert failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
    };
  }
}
