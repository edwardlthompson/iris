/**
 * Polls the git repos that enabled git routines watch (GAP-01), and raises CI-finished alerts (GAP-09). It runs `git` and
 * `gh` with fixed argument arrays and no shell, keeps one state per repo, and queues new events with `pushRoutineEvent`.
 * A repo is polled at most once a minute. A failed `gh` call marks the CI part as unread; git events still flow.
 */
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { atomicWriteJson } from "../atomic-store.js";
import { readStateFile, jsonObject } from "../state-file.js";
import { emitCiFinished } from "./ci-alerts.js";
import {
  diffGitRepo,
  type GitDoneRun,
  type GitEventDraft,
  type GitFailedRun,
  type GitObservation,
  type GitRepoState,
} from "./git-events.js";
import { pushRoutineEvent } from "./webhook-server.js";

const execFileAsync = promisify(execFile);

/** A repo is read at most this often. */
export const GIT_POLL_MS = 60_000;

const BRANCH = /^[A-Za-z0-9._/-]{1,200}$/;
const MAX_ERROR = 300;

export type GitWatch = { repo: string; branch?: string | undefined };

/** Runs one program with fixed arguments in `cwd` and resolves to its stdout. It rejects on a non-zero exit. */
export type GitRun = (file: string, args: string[], cwd: string) => Promise<string>;

export type GitPollDeps = {
  run: GitRun;
  readStates: () => Record<string, GitRepoState>;
  writeStates: (states: Record<string, GitRepoState>) => void;
  push: (repo: string, draft: GitEventDraft) => void;
  /** A watched branch's newest CI run has completed. Best effort: a failing listener does not stop the poll. */
  alert?: ((repo: string, branch: string, run: GitDoneRun) => void) | undefined;
  now: () => number;
};

function messageOf(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.length > MAX_ERROR ? `${text.slice(0, MAX_ERROR - 3)}...` : text;
}

type CiRead = { failed: GitFailedRun[]; latestDone?: GitDoneRun | undefined };

/** Reads `gh run list` output: the failed completed runs, and the newest completed run of any result. Throws on non-JSON. */
export function parseRuns(text: string): CiRead {
  const rows: unknown = JSON.parse(text);
  const read: CiRead = { failed: [] };
  if (!Array.isArray(rows)) return read;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const run = row as Record<string, unknown>;
    if (run.status !== "completed") continue;
    if (typeof run.databaseId !== "number" || typeof run.url !== "string") continue;
    const title = typeof run.displayTitle === "string" ? run.displayTitle : "CI run";
    const conclusion = typeof run.conclusion === "string" ? run.conclusion : "";
    read.latestDone ??= { id: run.databaseId, conclusion, title, url: run.url };
    if (conclusion === "failure") read.failed.push({ id: run.databaseId, title, url: run.url });
  }
  return read;
}

/** The failed completed runs in `gh run list` output. Throws when the text is not JSON. */
export function parseFailedRuns(text: string): GitFailedRun[] {
  return parseRuns(text).failed;
}

async function optionalRef(ref: string, cwd: string, run: GitRun): Promise<string | undefined> {
  try {
    const sha = (await run("git", ["rev-parse", "--verify", "--quiet", ref], cwd)).trim();
    return sha || undefined;
  } catch {
    return undefined;
  }
}

async function readCiRuns(
  branch: string,
  cwd: string,
  run: GitRun,
): Promise<CiRead & { error?: string | undefined }> {
  try {
    const text = await run(
      "gh",
      [
        "run",
        "list",
        "--branch",
        branch,
        "--limit",
        "20",
        "--json",
        "databaseId,conclusion,status,displayTitle,url",
      ],
      cwd,
    );
    return parseRuns(text);
  } catch (err) {
    return { failed: [], error: messageOf(err) };
  }
}

/** One read of a repo: its branch, its local and origin heads, and its CI runs. */
async function observeRepo(
  watch: GitWatch,
  run: GitRun,
): Promise<{ obs: GitObservation; ciError?: string | undefined }> {
  const cwd = watch.repo;
  const branch =
    watch.branch ?? (await run("git", ["rev-parse", "--abbrev-ref", "HEAD"], cwd)).trim();
  if (!BRANCH.test(branch) || branch === "HEAD") {
    throw new Error("The repo is on a detached HEAD, or the branch name is not allowed.");
  }
  const head = (await run("git", ["rev-parse", "--verify", `refs/heads/${branch}`], cwd)).trim();
  const subject = (await run("git", ["log", "-1", "--format=%s", head], cwd)).trim();
  const remoteHead = await optionalRef(`refs/remotes/origin/${branch}`, cwd, run);
  const ci = await readCiRuns(branch, cwd, run);
  return {
    obs: { branch, head, subject, remoteHead, failedRuns: ci.failed, latestDone: ci.latestDone },
    ciError: ci.error,
  };
}

/** One watch per resolved repo folder. A branch given by any routine for that repo is used. */
function uniqueWatches(watches: GitWatch[]): GitWatch[] {
  const byRepo = new Map<string, GitWatch>();
  for (const watch of watches) {
    const repo = resolve(watch.repo.trim());
    const branch = watch.branch?.trim() || undefined;
    const existing = byRepo.get(repo);
    if (!existing || (!existing.branch && branch)) byRepo.set(repo, { repo, branch });
  }
  return [...byRepo.values()];
}

/**
 * Polls each watched repo that is due, queues its new events, raises its CI-finished alert, and saves the states. A repo
 * that fails (a missing folder, a detached HEAD) keeps its old state and is tried again on the next pass.
 */
export async function pollGitRepos(watches: GitWatch[], deps: GitPollDeps): Promise<void> {
  const states = deps.readStates();
  let changed = false;
  for (const watch of uniqueWatches(watches)) {
    const now = deps.now();
    const prev = states[watch.repo];
    if (prev && now - prev.polledAt < GIT_POLL_MS) continue;
    try {
      const { obs, ciError } = await observeRepo(watch, deps.run);
      const { drafts, finished, state } = diffGitRepo(prev, obs, now, ciError);
      states[watch.repo] = state;
      changed = true;
      for (const draft of drafts) deps.push(watch.repo, draft);
      if (finished && deps.alert) {
        try {
          deps.alert(watch.repo, obs.branch, finished);
        } catch {
          /* an alert that fails must not stop the poll */
        }
      }
    } catch {
      // The repo cannot be read right now. Its state stays as it was, and the next pass tries again.
    }
  }
  if (changed) deps.writeStates(states);
}

const runCommand: GitRun = async (file, args, cwd) => {
  const { stdout } = await execFileAsync(file, args, {
    cwd,
    windowsHide: true,
    timeout: 20_000,
    maxBuffer: 2_000_000,
  });
  return stdout;
};

function stateFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "git-events.json");
}

/** The deps the host uses: real git and gh, the state in IRIS_HOME, the shared event queue, and the CI alert. */
export function productionGitDeps(): GitPollDeps {
  return {
    run: runCommand,
    readStates: () => readStateFile<Record<string, GitRepoState>>(stateFile(), {}, jsonObject),
    writeStates: (states) => {
      mkdirSync(dirname(stateFile()), { recursive: true });
      atomicWriteJson(stateFile(), states);
    },
    push: (repo, draft) => pushRoutineEvent("git", draft.detail, { tag: repo, event: draft.event }),
    alert: (repo, branch, run) =>
      emitCiFinished({
        repo,
        branch,
        runId: run.id,
        conclusion: run.conclusion,
        title: run.title,
        url: run.url,
        at: Date.now(),
      }),
    now: () => Date.now(),
  };
}
