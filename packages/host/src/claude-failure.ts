/** Claude Code finished the run but reported an error (is_error or non-success subtype). */
export class ClaudeRunError extends Error {
  constructor(
    readonly stopReason: string,
    readonly partial: string,
    /** Tool calls the run requested. Zero means the run did nothing before it failed. */
    readonly toolUses: number,
  ) {
    super(`Claude Code stopped (${stopReason})${reasonSuffix(partial)}`);
    this.name = "ClaudeRunError";
  }
}

/** The CLI's own reason, on one line and short enough for the phone's status text. */
function reasonSuffix(partial: string): string {
  const reason = partial.replace(/\s+/g, " ").trim().slice(0, 300);
  return reason ? `: ${reason}` : "";
}

/** Text shown on the phone when the Claude leg fails. Keeps the reason and says nothing was re-run. */
export function claudeFailureText(detail: string): string {
  const reason = detail.replace(/\s+/g, " ").trim().slice(0, 500) || "no reason reported";
  return `Claude Code did not finish: ${reason}. The prompt was not re-run on another leg, so check the live feed for any edits it made.`;
}
