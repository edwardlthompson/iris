/**
 * The CI follow-through loop (GAP-02). A failing CI run on a watched branch starts one fix turn, up to a cap. A green run
 * stops the loop and resets its count. The loop never merges and never pushes by itself: the fix turn runs through the
 * bot's normal approval path, so every push still asks the owner first.
 *
 * This module only decides. The routine runner acts on the decision. It has no I/O, so the tests cover every step.
 */

/** The default number of fix turns between two green runs. */
export const CI_MAX_ATTEMPTS = 3;
/** The most a routine may allow. A loop that needs more than this is a problem for the owner, not the bot. */
export const CI_MAX_ATTEMPTS_LIMIT = 5;

export type CiLoopState = {
  status: "watching" | "green" | "stopped";
  /** Fix turns started since the last green run. */
  attempts: number;
  /** The last run the loop acted on. */
  runId?: number | undefined;
  /** One line that says why the loop is where it is. It goes in the run log. */
  note?: string | undefined;
};

export type CiLoopInput =
  | { kind: "ci_failure"; runId: number; branch: string; title: string; url: string }
  | { kind: "ci_success"; runId: number }
  | { kind: "owner_stopped" };

export type CiLoopAction =
  | { kind: "none" }
  | { kind: "fix"; attempt: number; prompt: string }
  | { kind: "give_up"; note: string };

export function initialCiLoop(): CiLoopState {
  return { status: "watching", attempts: 0 };
}

/** The prompt for one fix turn. It names the run, asks for the smallest fix, and keeps merges and force-pushes out. */
export function buildCiFixPrompt(
  input: { runId: number; branch: string; title: string; url: string },
  attempt: number,
  maxAttempts: number,
): string {
  return [
    `CI failed on ${input.branch} (run ${input.runId}: ${input.title}). Fix attempt ${attempt} of ${maxAttempts}.`,
    `Run: ${input.url}`,
    "Read the failing check's log, find the root cause, and make the smallest change that fixes it.",
    "Run the repo's check locally before you push. The owner approves each push.",
    "Never merge, never force-push, and never change branch protection or CI settings to make checks pass.",
    "When the fix is ready, say in one short paragraph what changed and which check you ran.",
  ].join("\n");
}

/**
 * The next state and the action for one input. A green run resets the count. A failure starts a fix while attempts
 * remain; after the cap, the loop stops and the owner is told. A run that was already acted on is not acted on twice.
 */
export function nextCiLoop(
  state: CiLoopState,
  input: CiLoopInput,
  maxAttempts: number,
): { state: CiLoopState; action: CiLoopAction } {
  if (input.kind === "owner_stopped") {
    return {
      state: { ...state, status: "stopped", note: "Stopped by the owner." },
      action: { kind: "none" },
    };
  }
  if (input.kind === "ci_success") {
    return {
      state: { status: "green", attempts: 0, runId: input.runId, note: "Checks passed." },
      action: { kind: "none" },
    };
  }
  if (state.status === "stopped" || state.runId === input.runId) {
    return { state, action: { kind: "none" } };
  }
  if (state.attempts >= maxAttempts) {
    const note = `${maxAttempts} fix attempts used, and CI still fails on run ${input.runId}.`;
    return {
      state: { status: "stopped", attempts: state.attempts, runId: input.runId, note },
      action: { kind: "give_up", note },
    };
  }
  const attempt = state.attempts + 1;
  return {
    state: {
      status: "watching",
      attempts: attempt,
      runId: input.runId,
      note: `Fix attempt ${attempt} of ${maxAttempts}.`,
    },
    action: {
      kind: "fix",
      attempt,
      prompt: buildCiFixPrompt(input, attempt, maxAttempts),
    },
  };
}

const FAILURE_DETAIL = /^ci_failure run (\d+) failed on (\S+): (.*) (https?:\/\/\S+)$/;

/**
 * Reads the run from a `ci_failure` event's text (GAP-01 writes it). Returns null when the text has no run number.
 * The branch cannot contain a space or a colon, so the split is safe.
 */
export function parseCiFailure(
  detail: string,
): { runId: number; branch: string; title: string; url: string } | null {
  const match = FAILURE_DETAIL.exec(detail);
  if (match) {
    return {
      runId: Number(match[1]),
      branch: match[2] ?? "",
      title: match[3] ?? "",
      url: match[4] ?? "",
    };
  }
  const bare = /run (\d+)/.exec(detail);
  return bare ? { runId: Number(bare[1]), branch: "", title: "", url: "" } : null;
}
