import { ClaudeRunError } from "./claude-failure.js";

/**
 * Thrown when a leg may already have received the prompt, for example when the Cursor window takes
 * too long to report that it accepted it. Sending the prompt to another leg then would run it twice.
 */
export class AmbiguousSubmitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AmbiguousSubmitError";
  }
}

/**
 * True only when the prompt was certainly not sent, so another leg may take it. A command-line run that
 * has started counts as sent, whatever error it ends with.
 */
export function mayFailOver(err: unknown, runStarted = false): boolean {
  return !runStarted && !(err instanceof AmbiguousSubmitError);
}

/**
 * Idle ACP timeout (`stopReason === "timeout"`).
 * No tools → another model may take the prompt. Tools already ran → hard error (never toast as ready).
 */
export function actionForCliTimeout(ranTools: boolean): "failover" | "error" {
  return ranTools ? "error" : "failover";
}

const CREDITS_REFUSAL =
  /requires usage credits|credit balance is too low|can['’]t use your (?:claude )?subscription|plan has ended|payment is past due|claude\.ai\/settings\/billing/i;
const AUTH_OR_MISSING =
  /not logged in|please run \/login|authentication[_\s-]*error|unauthorized|\b401\b|enoent|not installed|not signed in|not ready/i;

/**
 * True when Claude Code refused the model before it ran a single tool, for example Fable 5.2 without
 * usage credits or expired CLI login. Nothing was done, so the next model in the order may take the prompt.
 */
export function refusedBeforeRun(err: unknown): boolean {
  if (err instanceof ClaudeRunError) {
    return (
      err.toolUses === 0 && (CREDITS_REFUSAL.test(err.partial) || AUTH_OR_MISSING.test(err.partial))
    );
  }
  const msg = err instanceof Error ? err.message : String(err);
  return AUTH_OR_MISSING.test(msg);
}
