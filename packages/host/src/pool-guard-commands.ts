/**
 * Guardian rules for what a worker run may do to the owner's files and processes. Pure: the caller passes the
 * names that existed before the run, so every rule can be tested without a repository.
 */

/** Build output and scratch files a run may create, rewrite or delete freely. */
export function isScratchName(name: string): boolean {
  return /\.(?:txt|out|log|tmp|bak)$/i.test(name) || /[-_]out\b/i.test(name);
}

const JUNK_COMMIT_RE =
  /(?:^|\/)(?:\$null|\.iris\/.*|hub-step\.err|SHA256SUMS\.txt|.*(?:_out|-out|-test|_bg)\.txt|test_out\.txt|.*\.(?:err|out|log|tmp|bak))$/i;
const BULK_GIT_ADD_RE = /\bgit\b[^|;&\n]*\badd\s+(?:--all|-A|\.(?:\s|$|[|;&]))/i;

/** True when an untracked path looks like agent/shell scratch that should not be swept up by `git add -A`. */
export function isJunkCommitPath(relPath: string): boolean {
  const norm = String(relPath || "")
    .trim()
    .replace(/\\/g, "/");
  return Boolean(norm) && JUNK_COMMIT_RE.test(norm);
}

/** Refuse blind `git add -A` / `git add .` when untracked scratch/agent artifacts sit in the repo (T31). */
export function gitBulkAddScratchReason(
  command: string,
  untrackedPaths: readonly string[],
): string | null {
  if (!BULK_GIT_ADD_RE.test(String(command || ""))) return null;
  const junk = untrackedPaths.filter(isJunkCommitPath);
  if (junk.length === 0) return null;
  const sample = junk.slice(0, 6).join(", ");
  const more = junk.length > 6 ? ` (+${junk.length - 6} more)` : "";
  return `Refused: bulk \`git add\` would commit scratch/agent artifacts (${sample}${more}). Stage only intentional source files by path (or delete/gitignore those files first).`;
}

const SYSTEM_CHANGE = /\b(?:reg\s+delete|sc\s+delete|schtasks\s+\/delete|diskpart|bcdedit)\b/i;
const DESTRUCTIVE_DEVICE_DATA =
  /\badb\b[^|;&\n]*\b(?:uninstall|shell\s+pm\s+clear)\b|\bpm\s+clear\b|\b(?:drop|truncate)\s+table\b/i;
const IRIS_STOP = /\b(?:taskkill|Stop-Process|pkill|killall|kill)\b[^|;&\n]*\biris/i;
const RECURSIVE_DELETE =
  /\b(?:Remove-Item|ri|rm|del|erase|rmdir|rd|unlink)\b[^|;&\n]*?(?:-Recurse\b|\s-(?=[a-z]{1,3}\b)[a-z]*r[a-z]*\b|\/s\b)|\brmtree\b|\brmSync\s*\([^)]*recursive/i;
const WILDCARD_DESTRUCTIVE =
  /\b(?:Remove-Item|ri|rm|del|erase|shred|truncate)\b[^|;&\n]*[*?]|\btruncate\s+-s\s*0\b/i;
const GITHUB_WRITE =
  /\bgh\s+(?:pr\s+(?:create|merge|close|edit|review|comment|ready|reopen|lock|unlock|update-branch)|issue\s+(?:create|close|edit|comment|reopen|delete|transfer|lock|unlock|pin|unpin)|release\s+(?:create|edit|delete|upload)|repo\s+(?:create|edit|delete|archive|rename|set-default)|workflow\s+(?:run|enable|disable)|secret\s+(?:set|delete)|variable\s+(?:set|delete)|label\s+(?:create|edit|delete))\b|\bgh\s+api\b[^|;&\n]*(?:\s-X\s*|--method\s*)(?:POST|PUT|PATCH|DELETE)\b|\bgh\s+api\b[^|;&\n]*\s(?:-f|-F|--field|--raw-field|--input)\b/i;
const GIT_CHANGE =
  /\bgit\b(?:[^|;&\n]*?\s)(?:reset|checkout|restore|clean|stash|rm|mv|commit|push|merge|rebase|switch|revert|cherry-pick|tag|am|apply|pull|add|update-ref)\b|\bgit\b[^|;&\n]*\bbranch\s+-[dD]\b/i;
const GIT_DESTRUCTIVE =
  /\bgit\b(?:[^|;&\n]*?\s)(?:reset|checkout|restore|clean|stash|rm|mv|merge|rebase|switch|revert|cherry-pick|am|apply|pull|update-ref)\b|\bgit\b[^|;&\n]*\bpush\b[^|;&\n]*(?:--force(?:-with-lease)?|\s-f\b)|\bgit\b[^|;&\n]*\bbranch\s+-[dD]\b/i;
const WRITE_VERB =
  /\b(?:Remove-Item|ri|rm|del|erase|rmdir|rd|unlink|shred|Move-Item|mv|move|ren|Rename-Item|Set-Content|Add-Content|Out-File|Clear-Content|Copy-Item|cp|copy|xcopy|Tee-Object|tee|truncate)\b|\bsed\s+-i\b|\bWriteAll(?:Text|Bytes)\b|\bwriteFile(?:Sync)?\b|\bappendFile(?:Sync)?\b|\brenameSync\b|\brmSync\b|\.Delete\(|\bos\.(?:remove|rename)\b|\bshutil\.|\bwrite_text\b|\brmtree\b/i;
const REDIRECT = /(?:^|[^2&>])>{1,2}\s*"?([^\s"&|;<>]+)/g;

function tokensOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9_.-]+/)
      .filter(Boolean),
  );
}

function existingFileRefusal(name: string): string {
  return `Refused: this command would change ${name}, an existing file. Existing files change only through edit_file, with the exact text to replace.`;
}

/** Why a shell command must not run in a worker run, or null when it may run. `protectedNames` are lower-case base names. */
export function commandGuardReason(
  command: string,
  protectedNames: ReadonlySet<string>,
  opts?: { allowGitWrite?: boolean | undefined },
): string | null {
  const cmd = String(command || "");
  if (SYSTEM_CHANGE.test(cmd)) {
    return "Refused: system-level changes (registry, services, scheduled tasks, disks) are not allowed in worker runs.";
  }
  if (DESTRUCTIVE_DEVICE_DATA.test(cmd)) {
    return "Refused: uninstalling apps or clearing device/table data destroys user data. For Android signature mismatches, rebuild/sign with the matching release key and use `adb install -r` — or ask the owner to uninstall explicitly.";
  }
  if (IRIS_STOP.test(cmd)) {
    return "Refused: stopping Iris processes is not allowed from a worker run. The owner controls the host.";
  }
  if (RECURSIVE_DELETE.test(cmd)) {
    return "Refused: recursive delete is not allowed in worker runs. Delete only single files this run created, or leave them for the owner.";
  }
  if (WILDCARD_DESTRUCTIVE.test(cmd)) {
    return "Refused: wildcard file deletion or zero-byte truncation is not allowed in worker runs.";
  }
  if (!opts?.allowGitWrite && GITHUB_WRITE.test(cmd)) {
    return "Refused: GitHub writes (pull requests, issues, releases, repository settings) are not allowed in worker runs unless the request asks for a commit, push or release. Read-only gh queries are fine.";
  }
  if (opts?.allowGitWrite) {
    if (GIT_DESTRUCTIVE.test(cmd)) {
      return "Refused: destructive git commands (reset, force-push, checkout, clean, rebase, branch -D) are not allowed even when commit/push is requested.";
    }
  } else if (GIT_CHANGE.test(cmd)) {
    return "Refused: git commands that change the work tree, the index or the history are not allowed in worker runs. Read-only git (status, diff, log, ls-files) is fine.";
  }
  const isProtected = (name: string) => protectedNames.has(name) && !isScratchName(name);
  for (const match of cmd.matchAll(REDIRECT)) {
    const base = (match[1] ?? "").split(/[\\/]/).pop()?.toLowerCase() ?? "";
    if (base && isProtected(base)) return existingFileRefusal(base);
  }
  if (WRITE_VERB.test(cmd)) {
    const hit = [...tokensOf(cmd)].find(isProtected);
    if (hit) return existingFileRefusal(hit);
  }
  return null;
}

const GIT_WRITE_WORD_RE = /\b(?:commit|push|release|tag)\b/gi;
const CLAUSE_BREAK_RE = /[.!?;:]\s|\n/;
const NEGATION_RE = /\b(?:not|never|no|without)\b|n't\b/i;

/**
 * True when the request asks for a git write: a commit, push, release or tag. A mention in the same clause after "not",
 * "never", "no", "without" or "n't" does not count, so "Do not push" leaves git writes off.
 */
export function requestsGitWrite(request: string): boolean {
  const text = String(request || "");
  for (const m of text.matchAll(GIT_WRITE_WORD_RE)) {
    const head = text.slice(0, m.index ?? 0);
    const clause = head.split(CLAUSE_BREAK_RE).pop() ?? head;
    if (!NEGATION_RE.test(clause.slice(-40))) return true;
  }
  return false;
}

/** Why a git_helper action must not run in this run, or null when it may. Writes need the request to ask for them. */
export function gitHelperRefusal(action: string, allowGitWrite: boolean): string | null {
  if (!allowGitWrite && (action === "commit" || action === "create_pr" || action === "create_mr")) {
    return `Rejected: git_helper ${action} needs the request to ask for a commit, push or release. Nothing was changed.`;
  }
  return null;
}

/** write_file may create a new file or append, but never replace one that existed before the run. */
export function writeFileGuardReason(
  relPath: string,
  opts: { existedBefore: boolean; mode: "overwrite" | "append" },
): string | null {
  if (opts.mode === "append" || !opts.existedBefore) return null;
  return `Refused: ${relPath} already exists. write_file cannot replace an existing file. To change part of it, use edit_file with startLine and endLine (the numbers read_file shows) and the new text as replacement, or with the exact target text copied from read_file. To add to the end, use write_file with mode "append".`;
}

/** delete_file works only on files this run created. The owner deletes everything else. */
export function deleteFileGuardReason(
  relPath: string,
  opts: { createdThisRun: boolean },
): string | null {
  if (opts.createdThisRun) return null;
  return `Refused: delete_file is not allowed in worker runs (${relPath}). Only the owner deletes files; leave it in place and say so in the report.`;
}
