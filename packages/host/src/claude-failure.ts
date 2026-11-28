/** Claude Code finished the run but reported an error (is_error or non-success subtype). */
export class ClaudeRunError extends Error {
  constructor(
    readonly stopReason: string,
    readonly partial: string,
  ) {
    super(`Claude Code stopped (${stopReason})`);
    this.name = "ClaudeRunError";
  }
}

/** Text shown on the phone when the Claude leg fails. Keeps the reason and says nothing was re-run. */
export function claudeFailureText(detail: string): string {
  const reason = detail.replace(/\s+/g, " ").trim().slice(0, 500) || "no reason reported";
  return `Claude Code did not finish: ${reason}. The prompt was not re-run on another leg, so check the live feed for any edits it made.`;
}
