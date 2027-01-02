/**
 * The CI fix turn's push gate (FU-01, decision CI-1). A fix turn may read, edit and test, but a step that pushes to a
 * remote must ask the owner first, whatever the bot's approval level. Turbo asks about nothing else, so it needs this
 * rule on its own. A scheduled turn has no one to ask, so the step is held, and the push does not run.
 *
 * Pure: no I/O. The pool runner, the CLI leg and the routine all ask the same two questions of this module.
 */

/**
 * `git push` at the start of a simple command, after any global options: `-C <dir>` (quoted or not), `-c key=value`,
 * `--no-pager`. It also matches after a quote or a `(` or a backtick, so `sh -c "git push"` and `$(git push)` are caught.
 */
const GIT_PUSH =
  /(?:^|[\s;&|("'`])git(?:\s+-[cC]\s*(?:"[^"]*"|'[^']*'|\S+)|\s+--?[\w-]+(?:=\S+)?)*\s+push(?=[\s"'`)]|$)/i;

/** True when shell text has a `git push` in any of its simple commands. A false positive only asks the owner. */
export function isGitPushCommand(text: string): boolean {
  return text.split(/\r?\n|;|&&|\|\||\||&/).some((part) => GIT_PUSH.test(part.trim()));
}

/**
 * True when a pool tool call must wait for the owner in a CI fix turn. An MCP call asks every time, because a server
 * can push and its request does not say so. A shell command asks when it contains a `git push`.
 */
export function pushGateAsks(
  pushGate: boolean,
  toolName: string,
  args: Record<string, unknown>,
): boolean {
  if (!pushGate) return false;
  if (toolName === "mcp_call") return true;
  if (toolName === "propose_command") return isGitPushCommand(String(args.command ?? ""));
  return false;
}

/** The routine's trigger says it is a CI follow-through loop. Only those turns get the push gate. */
export function routineHasPushGate(trigger: { kind: string; followThrough?: unknown }): boolean {
  return trigger.kind === "git" && trigger.followThrough !== undefined;
}
