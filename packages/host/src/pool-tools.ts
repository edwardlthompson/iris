import { randomBytes } from "node:crypto";
import { execFile, spawn, spawnSync } from "node:child_process";
import { readdirSync, unlinkSync } from "node:fs";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { promisify } from "node:util";
import { irisHome } from "./iris-home.js";
import { retryTransient } from "./fs-transient.js";
import { runPostEditDiagnostics } from "./pool-diagnostics.js";
import { clipOutput, OutputCapture } from "./pool-output.js";
import {
  formatCommandDiagnostic,
  normalizeWindowsShellCommand,
  timeoutMessage,
} from "./pool-tool-repair.js";
import { newFolderTypo, shrinkNote } from "./pool-write-guards.js";
import { lockedRepo } from "./workspace-lock.js";
import { listReadableRepos, resolveCatalogRepo } from "./cross-repo.js";
import { readDiff, readNamedFile } from "./workspace-file.js";
import { runOsSandboxedCommand } from "./os-sandbox.js";
import { inspectSqliteSchema, runReadOnlySqliteQuery } from "./pool-db.js";
import { listGitWorktrees, pruneGitWorktrees } from "./pool-worktree.js";
import { botApproval, listBots, type IrisBot } from "./bots-schedules.js";
import { lookupPeer, newBotCallBudget, type BotCallBudget } from "./bot-peers.js";
import { listLedgerRows, LedgerRowSchema, newLedgerId, saveLedgerRow } from "./ledger.js";
import { validateLedgerTransition } from "./ledger-rules.js";
import { listRoutines, saveRoutine } from "./triggers/routines.js";
import type { ApprovalLevel } from "./approval-ladder.js";

function killPidTree(pid: number): void {
  if (process.platform === "win32") {
    try {
      // Wait briefly so cargo/rustc/gradle grandchildren release file locks before we return.
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
        timeout: 3_000,
      });
    } catch {
      /* ignore */
    }
  } else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* ignore */
    }
  }
}
export {
  deleteLockedFile,
  editLockedFile,
  editLockedFileEdits,
  grepLockedFiles,
  listLockedFiles,
  resolveLockedPath,
  type EditPair,
} from "./pool-agent-tools.js";

const execFileAsync = promisify(execFile);

function runChildWithAbort(
  command: string,
  args: string[],
  opts: {
    cwd: string;
    shell: boolean;
    signal?: AbortSignal | undefined;
    timeoutMs?: number | undefined;
    onOutputChunk?: ((chunk: string) => void) | undefined;
  },
): Promise<string> {
  return new Promise((resolvePromise) => {
    if (opts.signal?.aborted) {
      resolvePromise("Command failed: Stopped by user.");
      return;
    }
    const child = spawn(command, args, {
      cwd: opts.cwd,
      shell: opts.shell,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const capture = new OutputCapture();
    // One decoder per stream, so a character whose bytes arrive in two chunks is not broken in two.
    const outDecoder = new StringDecoder("utf8");
    const errDecoder = new StringDecoder("utf8");
    let settled = false;
    let exitDrainTimer: NodeJS.Timeout | undefined;
    const finish = (text: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (exitDrainTimer) clearTimeout(exitDrainTimer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolvePromise(text);
    };
    const resolveWithCode = (code: number | null) => {
      const rest = outDecoder.end() + errDecoder.end();
      if (rest) capture.push(rest);
      const clean = capture.text().trim();
      if (code === 0) finish(clipOutput(clean, 8000) || "(no output)");
      else {
        const diag = formatCommandDiagnostic({
          cmd: command,
          cwd: opts.cwd,
          exitCode: code ?? 1,
          durationMs: Date.now() - startedAt,
          stdout: clean,
          stderr: "",
        });
        finish(`Command failed: ${diag}`.slice(0, 6000));
      }
    };
    const killNow = () => {
      if (child.pid) killPidTree(child.pid);
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    };
    const onAbort = () => {
      killNow();
      finish("Command failed: Stopped by user.");
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      killNow();
      finish(timeoutMessage(opts.timeoutMs ?? 120_000));
    }, opts.timeoutMs ?? 120_000);

    const append = (decoder: StringDecoder) => (chunk: Buffer) => {
      const s = decoder.write(chunk);
      if (!s) return;
      capture.push(s);
      opts.onOutputChunk?.(s);
    };
    const startedAt = Date.now();
    child.stdout?.on("data", append(outDecoder));
    child.stderr?.on("data", append(errDecoder));
    child.on("error", (err) => finish(`Command failed: ${err.message}`.slice(0, 4000)));
    // Detached GUI grandchildren (e.g. `start app.exe`) can inherit stdio pipes and delay `close` forever;
    // settle shortly after the shell itself exits.
    child.on("exit", (code) => {
      if (settled || exitDrainTimer) return;
      exitDrainTimer = setTimeout(() => resolveWithCode(code), 1_500);
      exitDrainTimer.unref?.();
    });
    child.on("close", (code) => resolveWithCode(code));
  });
}

const ALLOW = [
  ["git", "status"],
  ["git", "diff"],
  ["pnpm", "test"],
  ["pnpm", "lint"],
] as const;

export type PoolImage = { data: string; type?: string };

export function userContent(prompt: string, images?: PoolImage[]): string | unknown[] {
  const photos = (images || [])
    .filter((img) => img.data && img.data.length < 1_500_000)
    .slice(0, 4);
  if (!photos.length) return prompt;
  return [
    { type: "text", text: prompt },
    ...photos.map((img) => ({
      type: "image_url",
      image_url: { url: `data:${img.type || "image/jpeg"};base64,${img.data}` },
    })),
  ];
}

export function matchCommand(cmd: string): string[] | null {
  const parts = cmd.trim().split(/\s+/);
  const hit = ALLOW.find(
    (row) => row.length === parts.length && row.every((part, i) => part === parts[i]),
  );
  return hit ? [...hit] : null;
}

export function diffPaths(diff: string): string[] | null {
  const paths: string[] = [];
  for (const line of diff.split(/\r?\n/)) {
    const m = /^(?:\+\+\+|---) [ab]\/(.+)$/.exec(line);
    if (!m?.[1] || m[1] === "/dev/null") continue;
    const rel = m[1].replace(/\\/g, "/");
    if (!rel || rel.startsWith("/") || /^[A-Za-z]:/.test(rel) || rel.split("/").includes(".."))
      return null;
    paths.push(rel);
  }
  return paths.length ? paths : null;
}

export async function applyLockedDiff(diff: string, root = lockedRepo().path): Promise<string> {
  const paths = diffPaths(diff);
  if (!paths) return "Rejected: diff paths must stay inside the locked repo.";
  const dir = await mkdtemp(join(tmpdir(), "iris-patch-"));
  const file = join(dir, "change.diff");
  try {
    await writeFile(file, diff);
    await execFileAsync("git", ["apply", "--check", file], { cwd: root, windowsHide: true });
    await execFileAsync("git", ["apply", file], { cwd: root, windowsHide: true });
    return `Applied ${paths.join(", ")}`;
  } catch (err) {
    return `Patch failed: ${err instanceof Error ? err.message : String(err)}. Fix the hunk and call propose_patch once more.`.slice(
      0,
      500,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function runLockedCommand(
  cmd: string,
  root = lockedRepo().path,
  opts?: {
    turbo?: boolean | undefined;
    allowWorktree?: boolean | undefined;
    sandbox?: boolean | undefined;
    maxMemoryMb?: number | undefined;
    timeoutMs?: number | undefined;
    signal?: AbortSignal | undefined;
    onOutputChunk?: ((chunk: string) => void) | undefined;
  },
): Promise<string> {
  if (!opts?.allowWorktree && resolve(root) !== resolve(lockedRepo().path))
    return "Rejected: command root is not the lock.";
  if (opts?.sandbox) {
    const trimmed = normalizeWindowsShellCommand(cmd.trim());
    if (!trimmed) return "Rejected: empty command.";
    if (!opts?.turbo && !matchCommand(cmd)) return "Rejected: command is not allowlisted.";
    return runOsSandboxedCommand(trimmed, root, {
      maxMemoryMb: opts.maxMemoryMb,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      onOutputChunk: opts.onOutputChunk,
    });
  }
  if (opts?.turbo) {
    const trimmed = normalizeWindowsShellCommand(cmd.trim());
    if (!trimmed) return "Rejected: empty command.";
    return runChildWithAbort(trimmed, [], {
      cwd: root,
      shell: true,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      onOutputChunk: opts.onOutputChunk,
    });
  }
  const argv = matchCommand(cmd);
  if (!argv) return "Rejected: command is not allowlisted.";
  return runChildWithAbort(argv[0]!, argv.slice(1), {
    cwd: root,
    shell: process.platform === "win32",
    timeoutMs: opts?.timeoutMs,
    signal: opts?.signal,
    onOutputChunk: opts?.onOutputChunk,
  });
}

export async function writeLockedFile(
  relPath: string,
  content: string,
  root = lockedRepo().path,
  mode: "overwrite" | "append" = "overwrite",
): Promise<string> {
  const clean = String(relPath || "")
    .trim()
    .replace(/\\/g, "/");
  if (!clean) {
    return "Rejected: missing or empty 'path' argument. Pass a repo-relative file path like \"BUILD_PLAN.md\".";
  }
  if (
    clean.startsWith("/") ||
    /^[A-Za-z]:/.test(clean) ||
    clean.split("/").includes("..") ||
    clean === ".git" ||
    clean.startsWith(".git/")
  ) {
    return `Rejected: file path "${clean}" must stay inside the locked repo.`;
  }
  const absRoot = resolve(root);
  const absTarget = resolve(absRoot, clean);
  const rel = relative(absRoot, absTarget);
  if (!rel || rel.startsWith("..") || resolve(absRoot, rel) !== absTarget) {
    return "Rejected: file path escapes the locked repo.";
  }
  try {
    const lines = content.split(/\r?\n/).length;
    if (mode === "append") {
      await mkdir(dirname(absTarget), { recursive: true });
      // Adds to the end and keeps what is there, so an append-only file such as docs/NEWS_INBOX.md is never rewritten.
      await retryTransient(() => appendFile(absTarget, content, "utf8"));
      return `Appended ${lines} lines to ${clean}`;
    }
    const typo = await newFolderTypo(absRoot, absTarget);
    const before = await readFile(absTarget, "utf8").catch(() => null);
    if (before !== null && before === content) {
      // A model stuck on one error rewrites the same file again and again. Say that nothing changed, so it looks elsewhere.
      return `Rejected: no change. ${clean} already holds exactly this content (${lines} lines), so writing it again fixes nothing. Look at the line the error or failing check names, and change that line.`;
    }
    // Rule R-08: the bytes this overwrite replaces are kept under IRIS_HOME first. If that copy cannot be kept, nothing
    // is written, so a rewrite never destroys the only copy of a file.
    const previous = await readFile(absTarget).catch(() => null);
    const kept = previous === null ? null : await keepBeforeOverwrite(absRoot, clean, previous);
    if (previous !== null && kept === null) {
      return `Rejected: could not keep a copy of ${clean} before overwriting it, so nothing was written. The host log names the cause.`;
    }
    await mkdir(dirname(absTarget), { recursive: true });
    await retryTransient(() => writeFile(absTarget, content, "utf8"));
    const notes =
      (before === null ? "" : shrinkNote(clean, before, content)) +
      (typo
        ? `\nNote: this created the new folder "${typo.made}", next to the existing "${typo.near}". If that was a typo, delete the new file and write it under "${typo.near}" instead.`
        : "");
    const diag = await runPostEditDiagnostics(clean, absTarget, root);
    const keptNote = kept ? `\nPrevious content kept at ${kept}.` : "";
    return `Wrote ${clean} (${lines} lines)${notes}${keptNote}${diag}`;
  } catch (err) {
    return `Write failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  }
}

/** Rule R-08: the newest copies kept for each file. Older copies of the same file are removed when a new one is made. */
const BACKUP_COPIES_PER_FILE = 20;
let lastBackupStamp = 0;

/** A millisecond stamp that always increases in this process, so backup names sort in the order they were written. */
function nextBackupStamp(): number {
  lastBackupStamp = Math.max(Date.now(), lastBackupStamp + 1);
  return lastBackupStamp;
}

/** Names are `<stamp>-<hex>-<repo>-<file>`, so everything after the first two parts identifies the file. */
function pruneBackupCopies(dir: string): void {
  const byFile = new Map<string, string[]>();
  for (const name of readdirSync(dir)) {
    const parts = name.split("-");
    if (parts.length < 3) continue;
    const fileKey = parts.slice(2).join("-");
    byFile.set(fileKey, [...(byFile.get(fileKey) ?? []), name]);
  }
  for (const names of byFile.values()) {
    names.sort();
    for (const old of names.slice(0, Math.max(0, names.length - BACKUP_COPIES_PER_FILE))) {
      try {
        unlinkSync(join(dir, old));
      } catch (err) {
        console.error(
          `[iris] could not remove an old backup copy ${old}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }
}

/**
 * Rule R-08: the bytes an overwrite is about to replace are written under IRIS_HOME/write-backups first. Returns the
 * copy's path, or null when it cannot be written (the reason goes to the host log). Tidying older copies never blocks
 * the overwrite: a failure there is logged and the new copy is kept.
 */
async function keepBeforeOverwrite(
  absRoot: string,
  clean: string,
  bytes: Buffer,
): Promise<string | null> {
  const dir = join(irisHome(), "write-backups");
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "_");
  const file = join(
    dir,
    `${nextBackupStamp()}-${randomBytes(3).toString("hex")}-${safe(basename(absRoot))}-${safe(clean).slice(-120)}`,
  );
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(file, bytes, { flag: "wx" });
  } catch (err) {
    console.error(
      `[iris] could not keep a copy of ${clean} before overwriting it: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
  try {
    pruneBackupCopies(dir);
  } catch (err) {
    console.error(
      `[iris] could not tidy the old backup copies: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return file;
}

export function fileWindow(text: string, startArg?: string, countArg?: string): string {
  const lines = text.split(/\r?\n/);
  const start = Math.min(lines.length, Math.max(1, Number(startArg) || 1));
  const count = Math.min(800, Math.max(1, Number(countArg) || 250));
  const slice = lines.slice(start - 1, start - 1 + count);
  const end = start + slice.length - 1;
  const body = slice.map((line, i) => `${start + i}|${line}`).join("\n");
  const more = end < lines.length ? `\nPass start=${end + 1} to read the next lines.` : "";
  return `${lines.length} lines, showing ${start}-${end}${more}\n${body}`;
}

export async function execPoolTool(
  name: string,
  args: Record<string, string>,
  root = lockedRepo().path,
): Promise<string> {
  if (name === "list_repos") {
    const repos = await listReadableRepos();
    return JSON.stringify(repos, null, 2);
  }
  if (name === "sqlite_inspect") {
    return JSON.stringify(inspectSqliteSchema(resolve(root, String(args.path || ""))), null, 2);
  }
  if (name === "sqlite_query") {
    return JSON.stringify(
      runReadOnlySqliteQuery(
        resolve(root, String(args.path || "")),
        String(args.sql || ""),
        Number(args.maxRows) || 100,
      ),
      null,
      2,
    );
  }
  if (name === "worktree_list") {
    return JSON.stringify(await listGitWorktrees(root), null, 2);
  }
  if (name === "worktree_prune") {
    return pruneGitWorktrees(root);
  }
  if (name === "read_file") {
    const targetRepo = await resolveCatalogRepo(args.repo, root);
    if (targetRepo.error) return targetRepo.error;
    const file = await readNamedFile(String(args.path || ""), targetRepo.root);
    return file
      ? `${targetRepo.external ? `[${targetRepo.name}] ` : ""}${file.path}\n${fileWindow(file.text, args.start, args.count)}`
      : `File not in ${targetRepo.name}.`;
  }
  if (name === "git_diff") {
    const targetRepo = await resolveCatalogRepo(args.repo, root);
    if (targetRepo.error) return targetRepo.error;
    const diff = await readDiff(String(args.path || "."), targetRepo.root);
    return diff || "(no diff)";
  }
  if (
    name === "ledger_list" ||
    name === "ledger_audit" ||
    name === "ledger_save" ||
    name === "delegate_run" ||
    name === "delegate_now" ||
    name === "review_worker"
  ) {
    return execLedgerTool(name, args);
  }
  return "Unknown tool.";
}

export type LedgerToolContext = {
  callerBotId?: string | undefined;
  pmApproval?: ApprovalLevel | undefined;
  chain?: string[] | undefined;
  budget?: BotCallBudget | undefined;
  bots?: readonly IrisBot[] | undefined;
  askPeer?: ((bot: IrisBot, message: string) => Promise<string>) | undefined;
  reviewRun?: ((ledgerId: string, detail: string) => Promise<string>) | undefined;
};

/** Execute one of the six PM ledger tools (S87-05). */
export async function execLedgerTool(
  name: string,
  args: Record<string, unknown>,
  ctx: LedgerToolContext = {},
): Promise<string> {
  const bots = ctx.bots ? [...ctx.bots] : listBots();
  if (name === "ledger_list") {
    return JSON.stringify(listLedgerRows(), null, 2);
  }
  if (name === "ledger_audit") {
    const rows = listLedgerRows();
    const routines = listRoutines();
    const missingRoutine = rows.filter((r) => r.routineId && !routines.some((rt) => rt.id === r.routineId));
    const orphanRoutines = routines.filter((rt) => !rows.some((r) => r.routineId === rt.id));
    return JSON.stringify({ rows: rows.length, missingRoutine, orphanRoutines }, null, 2);
  }
  if (name === "ledger_save") {
    const raw = (args.row && typeof args.row === "object" ? args.row : args) as Record<string, unknown>;
    const parsed = LedgerRowSchema.safeParse({
      ...raw,
      id: typeof raw.id === "string" && raw.id ? raw.id : newLedgerId(),
      createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
    });
    if (!parsed.success) return JSON.stringify({ ok: false, error: parsed.error.message });
    if (parsed.data.status === "active") {
      return JSON.stringify({
        ok: false,
        error: "PM cannot activate a ledger row directly; save it as proposed for owner approval.",
      });
    }
    const worker = bots.find((b) => b.id === parsed.data.assigneeBotId);
    const err = validateLedgerTransition(parsed.data, {
      existingRows: listLedgerRows(),
      routines: listRoutines(),
      workerApproval: botApproval(worker),
      pmApproval: ctx.pmApproval,
    });
    if (err) return JSON.stringify({ ok: false, error: err });
    const saved = saveLedgerRow(parsed.data);
    return JSON.stringify({ ok: true, row: saved });
  }
  if (name === "delegate_run") {
    const assigneeBotId = String(args.assigneeBotId ?? "").trim();
    const worker = bots.find((b) => b.id === assigneeBotId);
    if (!worker) return JSON.stringify({ ok: false, error: `Unknown worker bot "${assigneeBotId}".` });
    const id = newLedgerId();
    const parsed = LedgerRowSchema.safeParse({
      id,
      assigneeBotId,
      brief: String(args.brief ?? ""),
      allowedToolKinds: Array.isArray(args.allowedToolKinds) ? args.allowedToolKinds : [],
      approval: args.approval,
      trigger: String(args.trigger ?? ""),
      tz: typeof args.tz === "string" && args.tz.trim() ? args.tz.trim() : "UTC",
      doneWhen: String(args.doneWhen ?? ""),
      status: "proposed",
      ownerApproved: false,
      createdAt: Date.now(),
    });
    if (!parsed.success) return JSON.stringify({ ok: false, error: parsed.error.message });
    const err = validateLedgerTransition(parsed.data, {
      existingRows: listLedgerRows(),
      routines: listRoutines(),
      workerApproval: botApproval(worker),
      pmApproval: ctx.pmApproval,
    });
    if (err) return JSON.stringify({ ok: false, error: err });
    const routine = saveRoutine({
      botId: assigneeBotId,
      name: String(args.name ?? parsed.data.brief.slice(0, 60)).trim() || "Delegated run",
      trigger: { kind: "schedule", cron: parsed.data.trigger, timezone: parsed.data.tz },
      prompt: parsed.data.brief,
      enabled: false,
    });
    const row = saveLedgerRow({ ...parsed.data, routineId: routine.id, status: "proposed" });
    return JSON.stringify({ ok: true, row, routine });
  }
  if (name === "delegate_now") {
    const budget = ctx.budget ?? newBotCallBudget();
    const chain = ctx.chain ?? (ctx.callerBotId ? [ctx.callerBotId] : []);
    const lookup = lookupPeer({
      bots,
      ref: String(args.bot ?? ""),
      chain,
      budget,
    });
    if (!lookup.ok) return JSON.stringify({ ok: false, error: lookup.reason });
    budget.left -= 1;
    const message = String(args.message ?? "").trim();
    const answer = ctx.askPeer ? await ctx.askPeer(lookup.bot, message) : `Queued for ${lookup.bot.name}`;
    return JSON.stringify({ ok: true, botId: lookup.bot.id, answer, budgetLeft: budget.left });
  }
  if (name === "review_worker") {
    const ledgerId = String(args.ledgerId ?? "").trim();
    const row = listLedgerRows().find((r) => r.id === ledgerId);
    if (!row) return JSON.stringify({ ok: false, error: `Unknown ledger row "${ledgerId}".` });
    const routine = row.routineId ? listRoutines().find((rt) => rt.id === row.routineId) : undefined;
    const last = routine?.runs[routine.runs.length - 1];
    if (!last || last.outcome === "ran") {
      return JSON.stringify({ ok: true, status: "skipped_passing", tokensSpent: 0 });
    }
    const review = ctx.reviewRun ? await ctx.reviewRun(ledgerId, last.detail) : `Failed run: ${last.detail}`;
    return JSON.stringify({ ok: true, status: "reviewed_failure", review });
  }
  return "Unknown tool.";
}

export const POOL_TOOLS = [
  {
    type: "function",
    function: {
      name: "list_repos",
      description:
        "List the git repos available for read-only inspection: local checkouts (name, path, branch, and which repo is locked for editing) and GitHub repos not cloned here (remote: true, path null). Pass a repo name to read_file or git_diff to read one; a GitHub repo is cloned read-only on first use. The locked repo is edited by default; another local repo is edited only when the owner allows it for this bot.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Read a line window from a file in the locked repo or another local repo (pass optional repo name, e.g. 'Argus'). Lines are numbered.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          repo: { type: "string", description: "Optional other repo name or path to read from" },
          start: { type: "string" },
          count: { type: "string" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_outline",
      description:
        "List top-level functions, classes, exports, and line numbers of a file in the locked repo before reading specific line windows.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          repo: {
            type: "string",
            description: "Optional external repo (requires explicit user permission)",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_diff",
      description: "Show the git diff in the locked repo or another local repo (read-only).",
      parameters: {
        type: "object",
        properties: { path: { type: "string" }, repo: { type: "string" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_patch",
      description: "Apply a unified diff in the locked repo immediately.",
      parameters: { type: "object", properties: { diff: { type: "string" } }, required: ["diff"] },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description:
        "Replace exact target snippet(s) in an existing file inside the locked repo. Pass target + replacement for one edit, or edits: [{ target, replacement }, ...] to apply multiple edits in a single atomic call.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          repo: {
            type: "string",
            description:
              "Optional other local repo to edit. Refused unless the owner allows edits to other repos for this bot.",
          },
          target: { type: "string" },
          replacement: { type: "string" },
          startLine: {
            type: "integer",
            description:
              "Optional 1-based start line for line-range replacement (requires endLine).",
          },
          endLine: {
            type: "integer",
            description: "Optional 1-based inclusive end line for line-range replacement.",
          },
          edits: {
            type: "array",
            items: {
              type: "object",
              properties: {
                target: { type: "string" },
                replacement: { type: "string" },
              },
              required: ["target", "replacement"],
            },
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description:
        'Create or overwrite a file in the locked repo with full UTF-8 content (ideal for new files like CODE_REVIEW.md or clean rewrites). Use mode "append" to add to the end of an existing file and keep what is already there.',
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          repo: {
            type: "string",
            description:
              "Optional other local repo to write. Refused unless the owner allows edits to other repos for this bot.",
          },
          content: { type: "string" },
          mode: {
            type: "string",
            enum: ["overwrite", "append"],
            description:
              "overwrite (default) replaces the whole file. append adds the content to the end and keeps the rest.",
          },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a file inside the locked repo.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          repo: {
            type: "string",
            description:
              "Optional other local repo to delete from. Refused unless the owner allows edits to other repos for this bot.",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description:
        "List files and directories inside the locked repo or another local repo (read-only; skips node_modules, .git, dist, target).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          repo: { type: "string", description: "Optional other repo name or path to inspect" },
          pattern: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "grep_search",
      description:
        "Search across the locked repo or another local repo (read-only) using extended regex or plain text via git grep.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          path: { type: "string" },
          repo: { type: "string", description: "Optional other repo name or path to search" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_references",
      description:
        "Find definitions and call-site references for a symbol name across the locked repo (filtering out comment lines).",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string" },
          path: { type: "string" },
        },
        required: ["symbol"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lsp_symbol",
      description:
        "TypeScript/JS Language Server queries: hover type/signature, go_to_definition, rename_symbol across the locked repo, code_actions (quick fixes and auto-imports at a position; index 0 lists them, and a number from the list applies that fix), or find_references (every use of a symbol across the locked repo, up to 100 listed).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "hover",
              "go_to_definition",
              "rename_symbol",
              "code_actions",
              "find_references",
              "document_symbols",
              "workspace_symbols",
              "call_hierarchy",
              "type_hierarchy",
              "folding_ranges",
              "inlay_hints",
            ],
          },
          path: { type: "string" },
          line: { type: "number" },
          column: { type: "number" },
          newName: { type: "string" },
          index: { type: "number" },
        },
        required: ["action", "path", "line", "column"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "inspect_document",
      description:
        "Inspect PDF, DOCX, XLSX text/tables, or compare two images (`comparePath`) inside the locked repo.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          comparePath: { type: "string" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "atomic_edit",
      description:
        "Apply cross-file edits atomically: if any file fails to match, all modified files roll back.",
      parameters: {
        type: "object",
        properties: {
          edits: {
            type: "array",
            items: {
              type: "object",
              properties: {
                path: { type: "string" },
                target: { type: "string" },
                replacement: { type: "string" },
                startLine: { type: "number" },
                endLine: { type: "number" },
              },
              required: ["path", "replacement"],
            },
          },
        },
        required: ["edits"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ast_rewrite",
      description:
        "Structural TypeScript or JavaScript rewrite: renames the callee of every call to `callee` in one file, by syntax tree, so strings, comments and other names are untouched. Previews unless apply is true.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          callee: { type: "string", description: "The call to rename, e.g. console.log" },
          replacement: { type: "string", description: "The new callee, e.g. logger.info" },
          apply: { type: "boolean", description: "Write the rewrite. Omit or false to preview." },
        },
        required: ["path", "callee", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_helper",
      description:
        "Git commit, create GitHub PR (`create_pr`) or GitLab MR (`create_mr`), list merge conflicts (`conflicts`), or read the review comments on the branch's pull request (`review_comments`, read only).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["commit", "create_pr", "create_mr", "conflicts", "review_comments"],
          },
          message: { type: "string" },
          title: { type: "string" },
          body: { type: "string" },
          targetBranch: { type: "string" },
          files: { type: "array", items: { type: "string" } },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_image",
      description:
        "Generate images (logos, app mockups, illustrations) via Iris's local/cloud image pipeline, returning options and model info.",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          useCase: { type: "string", enum: ["general", "logo", "app-design"] },
          count: { type: "number" },
        },
        required: ["prompt"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "notebook_edit",
      description:
        "Read, edit, add, delete, or execute cells in a `.ipynb` Jupyter Notebook inside the locked repo.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["read", "edit_cell", "add_cell", "delete_cell", "execute"],
          },
          path: { type: "string" },
          cellIndex: { type: "number" },
          cellType: { type: "string", enum: ["code", "markdown"] },
          source: { type: "string" },
        },
        required: ["action", "path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "semantic_search",
      description:
        "Natural-language code search over tracked files in the locked repo when you don't know the exact symbol name.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_command",
      description:
        "Run a shell command in the locked repo (e.g. git status, pnpm typecheck, pnpm lint, pnpm test, gradlew.bat :app:compileDebugKotlin --no-daemon). On Windows it runs in cmd.exe: use `.\\gradlew.bat` or `gradlew.bat` (never `./gradlew.bat`), and do not pipe through `| findstr`, `| grep`, or `| tail` (pipes hide errors). Runs immediately in Turbo mode, or after user approval otherwise.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "spawn_subagents",
      description:
        "Run up to 4 independent subagents in parallel to inspect, audit, edit, or verify different areas of the repo concurrently. Set worktree=true to isolate each worker in its own temporary git worktree. A role of explore or plan makes the worker read-only: it cannot change files or run commands. Any other role keeps every tool.",
      parameters: {
        type: "object",
        properties: {
          worktree: { type: "boolean" },
          background: { type: "boolean" },
          tasks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                role: { type: "string" },
                prompt: { type: "string" },
                model: { type: "string" },
                worktree: { type: "boolean" },
              },
              required: ["role", "prompt"],
            },
          },
        },
        required: ["tasks"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "subagent_status",
      description:
        "Check a background subagent started by spawn_subagents with background=true, by its id (for example bg-3). Returns that it is still running, or its answer once it has finished.",
      parameters: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_plan",
      description:
        "Show a live progress checklist in the Iris UI (2-8 short steps with status: pending, in_progress, done, or failed).",
      parameters: {
        type: "object",
        properties: {
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                status: { type: "string", enum: ["pending", "in_progress", "done", "failed"] },
              },
              required: ["title", "status"],
            },
          },
        },
        required: ["steps"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_memory",
      description:
        "Save a durable project preference, architecture rule, or gotcha to cross-agent repo memory so future turns remember it.",
      parameters: {
        type: "object",
        properties: { note: { type: "string" } },
        required: ["note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the public web for up-to-date library docs, APIs, or error solutions. Returns top titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description:
        "Fetch a public http(s) documentation page and return clean readable text (capped at 12,000 chars).",
      parameters: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_symbol",
      description:
        "Search the repo's symbol index for exported functions, classes, types, or methods by name (faster than raw grep).",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "mcp_list",
      description:
        "List configured MCP servers (from .cursor/mcp.json or ~/.iris/mcp.json) and their available tools.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "mcp_call",
      description: "Call a tool on a configured MCP server by server name and tool name.",
      parameters: {
        type: "object",
        properties: {
          server: { type: "string" },
          tool: { type: "string" },
          arguments: { type: "object" },
        },
        required: ["server", "tool"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_action",
      description:
        "Control a headless browser (navigate, extract text, click, fill, screenshot) for JS-rendered pages or local web previews.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "navigate",
              "extract",
              "click",
              "fill",
              "screenshot",
              "verify_ui",
              "takeover",
              "trace_start",
              "trace_stop",
            ],
          },
          url: { type: "string" },
          selector: { type: "string" },
          text: { type: "string" },
          waitMs: { type: "number" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "load_skill",
      description:
        "Load the full SKILL.md instructions for a discovered local or workspace skill by name.",
      parameters: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_skill",
      description:
        "Create or update a reusable SKILL.md skill under ~/.iris/skills/<name>/SKILL.md for Iris bots and coding chat.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Short kebab-case slug, e.g. api-tester" },
          description: { type: "string", description: "One-line summary of when to use it" },
          instructions: { type: "string", description: "Markdown instructions for the skill" },
        },
        required: ["name", "instructions"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "device_action",
      description:
        "Remotely control the user's connected Desktop/Android device without screenshots. Use node_capabilities to discover a node, then ui_snapshot/ui_click/ui_fill/ui_extract to drive its UI by CSS selector. target selects which node answers (android, desktop, any).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "clipboard_read",
              "open_url",
              "notify",
              "focus_window",
              "active_window",
              "node_capabilities",
              "ui_click",
              "ui_fill",
              "ui_extract",
              "ui_snapshot",
            ],
          },
          target: { type: "string", enum: ["android", "desktop", "any"] },
          url: { type: "string" },
          text: { type: "string", description: "Text for notify / ui_fill" },
          selector: { type: "string", description: "CSS selector for ui_* actions" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_owner",
      description:
        "Ask the owner a question and wait for the answer, when a choice is theirs to make. Give two to four short choices. The last choice is used if the owner does not answer within two minutes, so make it the safe one. In Turbo mode nothing is asked: decide and say what you chose.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          choices: { type: "array", items: { type: "string" } },
        },
        required: ["question", "choices"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "shell_session",
      description:
        "Manage persistent background shell sessions (start, read, send_input, kill, list, watch) for dev servers, watchers, or interactive commands. start returns a session id: pass it back as sessionId for read, send_input, watch and kill. On Windows the command runs in PowerShell, not cmd: write `Set-Location 'D:/app'; ./gradlew.bat run` instead of `cd /d D:/app && gradlew.bat run`, and use `;` instead of `&&`. watch sends the owner's phone a notice for each new output line that holds the pattern (case-insensitive), and one when the session ends.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["start", "read", "send_input", "kill", "list", "watch"],
          },
          command: { type: "string" },
          sessionId: { type: "string" },
          input: { type: "string" },
          pattern: { type: "string" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "subagent_message",
      description:
        "Send a message to another parallel coding subagent in this batch (`send`) or read messages sent to you (`read`).",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["send", "read"] },
          to: {
            type: "string",
            description: "Target subagent role label (e.g. 'Worker 2' or 'all').",
          },
          text: { type: "string" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_user",
      description:
        "Ask a structured multiple-choice decision question (2 to 4 choices). In interactive mode the owner answers; in Turbo mode the SystemOne Decider answers grounded in AGENT.md and docs/DECISIONS.md.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          choices: { type: "array", items: { type: "string" } },
        },
        required: ["question", "choices"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish_turn",
      description:
        "Submit ledger-backed completion proof for multi-requirement turns (R1..Rn). List each requirement id, status ('met' or 'deferred'), actual filesChanged paths, and verificationCmd run.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string" },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                status: { type: "string", enum: ["met", "deferred"] },
                filesChanged: { type: "array", items: { type: "string" } },
                verificationCmd: { type: "string" },
                note: { type: "string" },
              },
              required: ["id", "status"],
            },
          },
          openRisks: { type: "array", items: { type: "string" } },
        },
        required: ["summary", "items"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "sqlite_inspect",
      description: "Inspect tables and SQL schemas of a local SQLite database read-only.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Path to .sqlite/.db file" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "sqlite_query",
      description: "Run a read-only SELECT/WITH/PRAGMA/EXPLAIN query on a local SQLite database.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          sql: { type: "string" },
          maxRows: { type: "number" },
        },
        required: ["path", "sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "worktree_list",
      description: "List active git worktrees for the locked repository.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "worktree_prune",
      description: "Prune stale git worktree administrative metadata.",
      parameters: { type: "object", properties: {} },
    },
  },
];

/** Safe tool subset for Chat / Grok bots (web lookup, browser, skills, memory, and sandboxed per-bot PC workspace + commands). */
export const CHAT_ONLY_TOOLS = POOL_TOOLS.filter((t) =>
  [
    "web_search",
    "web_fetch",
    "browser_action",
    "load_skill",
    "save_skill",
    "device_action",
    "save_memory",
    "list_repos",
    "list_files",
    "read_file",
    "grep_search",
    "write_file",
    "edit_file",
    "delete_file",
    "propose_command",
  ].includes(t.function.name),
);

const CORE_CODING_TOOL_NAMES = new Set([
  "read_file",
  "edit_file",
  "atomic_edit",
  "write_file",
  "delete_file",
  "propose_patch",
  "list_files",
  "grep_search",
  "semantic_search",
  "get_outline",
  "find_symbol",
  "propose_command",
  "web_search",
  "web_fetch",
  "mcp_list",
  "mcp_call",
  "update_plan",
  "ask_user",
  "ask_owner",
  "finish_turn",
]);

/** A prompt that asks for an app to be driven on a connected desktop, tablet or phone. */
const DEVICE_PROMPT_RE =
  /\b(?:desktop app|android app|(?:iris|device|desktop|android) remote|on (?:the |my )?(?:phone|tablet|android|desktop)|device[_ ]action|node_capabilities|ui_(?:snapshot|click|fill|extract))\b/i;

/** A prompt that needs a server, watcher or app to keep running while the agent checks it. */
const LONG_PROCESS_PROMPT_RE =
  /\b(?:dev server|watch mode|watcher|long[- ]running|keeps? running|in the background|(?:launch|start|run) the (?:desktop |android )?(?:app|server))\b/i;

/** Slim local-model toolsets (#163): keep small/local windows uncluttered (6–8 tools max). */
export const LOCAL_CORE_CODING_TOOL_NAMES = new Set([
  "read_file",
  "edit_file",
  "write_file",
  "list_files",
  "grep_search",
  "propose_command",
  "finish_turn",
]);

export const LOCAL_CORE_CHAT_TOOL_NAMES = new Set([
  "read_file",
  "write_file",
  "edit_file",
  "list_files",
  "web_search",
  "propose_command",
]);

/** Selects a compact 6–8 tool set for local/small models while adding obvious task-specific tools. */
export function selectLocalTools<T extends { function: { name: string } }>(
  tools: readonly T[],
  opts: { prompt?: string | undefined; chatOnly?: boolean | undefined } = {},
): T[] {
  const p = String(opts.prompt || "");
  const allowed = new Set(
    opts.chatOnly ? LOCAL_CORE_CHAT_TOOL_NAMES : LOCAL_CORE_CODING_TOOL_NAMES,
  );
  if (opts.chatOnly) {
    if (/\b(https?:\/\/|fetch|webpage|page|url|link)\b/i.test(p)) allowed.add("web_fetch");
    if (/\b(memory|remember)\b/i.test(p)) allowed.add("save_memory");
    if (/\b(delete|remove file)\b/i.test(p)) allowed.add("delete_file");
  } else {
    if (/\b(delete|remove file)\b/i.test(p)) allowed.add("delete_file");
    if (/\b(search web|look up|web search|docs online|url|https?:\/\/)\b/i.test(p)) {
      allowed.add("web_search");
      allowed.add("web_fetch");
    }
    if (/\b(pdf|docx|xlsx|pptx|spreadsheet|notebook|ipynb)\b/i.test(p)) {
      allowed.add("inspect_document");
    }
  }
  const picked = tools.filter((t) => allowed.has(t.function.name));
  return picked.length > 0 ? picked : tools.slice(0, 8);
}

export const CHAT_READ_ONLY_TOOL_NAMES = new Set([
  "read_file",
  "list_files",
  "grep_search",
  "web_search",
  "web_fetch",
]);

const CHAT_EDIT_INTENT_RE =
  /\b(?:save|write|create|edit|update|modify|delete|remove|export|append|rename|clean|fix|build|generate|chart|graph|spreadsheet|xlsx|xls|csv|pdf|docx|pptx|json|report|script|python|node|run|execute|command|shell|install|browser|screenshot|memory|remember|skill|device|phone|tablet|repo)\b|[\w.-]+\.(?:csv|json|xlsx|xls|pdf|docx|pptx|md|txt|py|js|mjs|ts|html)/i;

const NEGATED_WRITE_RE =
  /\b(?:do not|don't|never|without)\s+(?:create|write|edit|modify|update|touch|save|delete|remove)\b/i;

/** Returns true when a chatOnly prompt appears to need mutating, shell, or specialized tools. */
export function needsEditToolsForChat(prompt?: string | undefined): boolean {
  const p = String(prompt || "");
  if (!p.trim()) return false;
  if (NEGATED_WRITE_RE.test(p)) {
    const stripped = p.replace(
      /\b(?:do not|don't|never|without)\s+(?:create|write|edit|modify|update|touch|save|delete|remove)\b[^.\n]*/gi,
      "",
    );
    return CHAT_EDIT_INTENT_RE.test(stripped);
  }
  return CHAT_EDIT_INTENT_RE.test(p);
}

/**
 * Task-scoped core toolset (#58): keeps a lean core toolset by default so mid-tier API models
 * don't misfire on 25+ overlapping tools, attaching specialized tools only when relevant.
 */
export function selectScopedTools<T extends { function: { name: string } }>(
  tools: readonly T[],
  opts: {
    prompt?: string | undefined;
    chatOnly?: boolean | undefined;
    chatToolBudget?: "auto" | "readonly" | "full" | undefined;
  } = {},
): T[] {
  if (opts.chatOnly) {
    const budget = opts.chatToolBudget ?? "auto";
    if (budget === "readonly" || (budget === "auto" && !needsEditToolsForChat(opts.prompt))) {
      const lean = tools.filter((t) => CHAT_READ_ONLY_TOOL_NAMES.has(t.function.name));
      return lean.length > 0 ? lean : [...tools];
    }
    return [...tools];
  }
  const p = String(opts.prompt || "");
  const extra = new Set<string>();
  if (/\b(image|logo|diagram|illustration|art|picture|png|svg)\b/i.test(p))
    extra.add("generate_image");
  if (/\b(pdf|docx|xlsx|pptx|spreadsheet|document|notebook|ipynb)\b/i.test(p)) {
    extra.add("inspect_document");
    extra.add("notebook_edit");
  }
  if (/\b(symbol|definition|references|rename|lsp|refactor|ast)\b/i.test(p)) {
    extra.add("lsp_symbol");
    extra.add("find_references");
    extra.add("ast_rewrite");
  }
  if (/\b(parallel|subagent|worker|worktree|fan.?out)\b/i.test(p)) {
    extra.add("spawn_subagents");
    extra.add("subagent_status");
    extra.add("subagent_message");
  }
  if (/\b(git|diff|commit|branch|other repo|cross-repo)\b/i.test(p)) {
    extra.add("git_diff");
    extra.add("git_helper");
    extra.add("list_repos");
  }
  if (/\b(memory|remember|skill|browser|screenshot|ui)\b/i.test(p)) {
    extra.add("save_memory");
    extra.add("load_skill");
    extra.add("save_skill");
    extra.add("browser_action");
  }
  // The remote. Without this the model never saw device_action on a normal Code-chat turn: a run told to launch the
  // desktop app and check it on Android had no way to do either, and said it was done (2026-12-18).
  if (DEVICE_PROMPT_RE.test(p)) extra.add("device_action");
  // A process that has to keep running: propose_command stops at 120 seconds.
  if (LONG_PROCESS_PROMPT_RE.test(p)) extra.add("shell_session");
  if (/\b(sqlite|sql|database|db|schema|query)\b/i.test(p)) {
    extra.add("sqlite_inspect");
    extra.add("sqlite_query");
  }
  if (/\b(worktree|worktrees)\b/i.test(p)) {
    extra.add("worktree_list");
    extra.add("worktree_prune");
  }
  return tools.filter(
    (t) => CORE_CODING_TOOL_NAMES.has(t.function.name) || extra.has(t.function.name),
  );
}
