/**
 * Git facts for the git routine trigger (GAP-01) and for CI-finished alerts (GAP-09). `diffGitRepo` compares one poll
 * with the last one and says which events are new. It does no I/O, so the poller and the tests share it.
 *
 * The first poll of a repo, or of a new branch, only sets the baseline: history is never reported. CI has its own
 * baseline, so a `gh` failure on the first poll cannot turn old failed runs into events later.
 */
import type { GitTriggerEvent } from "./routines.js";

export type GitFailedRun = { id: number; title: string; url: string };

/** The newest completed CI run on a branch, whatever its result. */
export type GitDoneRun = { id: number; conclusion: string; title: string; url: string };

/** What one poll saw in one repo on one branch. */
export type GitObservation = {
  branch: string;
  /** The commit the branch points to locally. */
  head: string;
  /** The subject line of `head`. */
  subject: string;
  /** The commit origin has for this branch, when origin has it. */
  remoteHead?: string | undefined;
  /** Completed CI runs on this branch that failed, as `gh run list` reported them. */
  failedRuns: GitFailedRun[];
  /** The newest completed CI run on this branch, when `gh` could be read. */
  latestDone?: GitDoneRun | undefined;
};

/** What the poller keeps for one repo between polls. */
export type GitRepoState = {
  branch: string;
  head: string;
  remoteHead?: string | undefined;
  /** Failed run ids already reported, or seen at the CI baseline. */
  seenRuns: number[];
  /** True once one CI read has succeeded on this branch. Until then failed runs are history, not events. */
  ciBaselined: boolean;
  /** The newest completed run the last good CI read saw. A different one later means a run finished. */
  lastDoneRunId?: number | undefined;
  polledAt: number;
  /** The last poll's CI error, when `gh` could not read the runs. Git events still flow. */
  ciError?: string | undefined;
};

export type GitEventDraft = { event: GitTriggerEvent; detail: string };

/** How many failed run ids are remembered per repo. `gh run list` only shows recent runs anyway. */
export const SEEN_RUNS_CAP = 100;

const MAX_TITLE = 200;

function short(sha: string): string {
  return sha.slice(0, 7);
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

function capSeen(ids: number[]): number[] {
  return [...new Set(ids)].slice(-SEEN_RUNS_CAP);
}

/** The CI part of one poll: which failed runs are new, and the run ids to remember. */
function nextCiState(
  same: GitRepoState | undefined,
  branch: string,
  failed: GitFailedRun[],
  observed: boolean,
): { drafts: GitEventDraft[]; seenRuns: number[]; baselined: boolean } {
  const ids = failed.map((run) => run.id);
  if (!observed) {
    return { drafts: [], seenRuns: same?.seenRuns ?? [], baselined: same?.ciBaselined ?? false };
  }
  if (!same || !same.ciBaselined) {
    return { drafts: [], seenRuns: capSeen(ids), baselined: true };
  }
  const seen = new Set(same.seenRuns);
  const drafts = failed
    .filter((run) => !seen.has(run.id))
    .map((run) => ({
      event: "ci_failure" as const,
      detail: `ci_failure run ${run.id} failed on ${branch}: ${clip(run.title, MAX_TITLE)} ${run.url}`,
    }));
  return { drafts, seenRuns: capSeen([...same.seenRuns, ...ids]), baselined: true };
}

/**
 * The events that are new since `prev`, and the state to keep. Each event is named in `event`, and its `detail` starts
 * with that name, so a reader of the raw queue can tell them apart. `finished` is the run that just completed, when the
 * newest completed run changed since the last good CI read; it feeds the CI-finished alert. `ciError` is set when `gh`
 * could not be read: the previous CI state is then kept, so nothing is reported twice or lost.
 */
export function diffGitRepo(
  prev: GitRepoState | undefined,
  obs: GitObservation,
  now: number,
  ciError?: string | undefined,
): { drafts: GitEventDraft[]; finished?: GitDoneRun | undefined; state: GitRepoState } {
  const same = prev && prev.branch === obs.branch ? prev : undefined;
  const drafts: GitEventDraft[] = [];
  if (same && obs.head !== same.head) {
    drafts.push({
      event: "commit",
      detail: `commit ${short(obs.head)} on ${obs.branch}: ${clip(obs.subject, MAX_TITLE)}`,
    });
  }
  if (same && obs.remoteHead && obs.remoteHead !== same.remoteHead) {
    drafts.push({
      event: "push",
      detail: `push ${short(obs.remoteHead)} to origin/${obs.branch}: ${clip(obs.subject, MAX_TITLE)}`,
    });
  }
  const observed = ciError === undefined;
  const ci = nextCiState(same, obs.branch, obs.failedRuns, observed);
  drafts.push(...ci.drafts);

  let lastDoneRunId = same?.lastDoneRunId;
  let finished: GitDoneRun | undefined;
  if (observed) {
    const done = obs.latestDone;
    if (same?.ciBaselined && done && done.id !== same.lastDoneRunId) finished = done;
    lastDoneRunId = done?.id;
  }
  if (finished?.conclusion === "success") {
    drafts.push({
      event: "ci_success",
      detail: `ci_success run ${finished.id} passed on ${obs.branch}: ${clip(finished.title, MAX_TITLE)} ${finished.url}`,
    });
  }
  return {
    drafts,
    finished,
    state: {
      branch: obs.branch,
      head: obs.head,
      remoteHead: obs.remoteHead,
      seenRuns: ci.seenRuns,
      ciBaselined: ci.baselined,
      lastDoneRunId,
      polledAt: now,
      ciError,
    },
  };
}
