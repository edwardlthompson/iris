/** One choice an agent offers in session/request_permission. Ids differ per agent, so they are never guessed. */
export type PermissionOption = { optionId: string; name?: string; kind?: string };

export type PermissionDecision = "allow" | "reject";

const KINDS: Record<PermissionDecision, string[]> = {
  allow: ["allow_once", "allow_always"],
  reject: ["reject_once", "reject_always"],
};

const LEGACY_IDS: Record<PermissionDecision, RegExp> = {
  allow: /^(allow|accept|approve|yes)/i,
  reject: /^(reject|deny|no|cancel)/i,
};

/** Variables that change what a command runs, or where it finds code or config. A saved rule must not approve them. */
const RISKY_ENV =
  /^(PATH|HOME|LD_.+|DYLD_.+|NODE_OPTIONS|PYTHONPATH|PYTHONUSERBASE|JVM_FLAGS|GIT_CONFIG.*|GIT_SSH_COMMAND)$/;

/**
 * The first risky variable that a command, or the title of a request for one, sets: a token that starts with the name
 * and an equals sign. The check errs toward asking. An argument that only looks like an assignment also counts.
 */
export function setsRiskyEnv(text: string): string | null {
  for (const token of text.split(/[\s;&|()]+/)) {
    const match = /^["'`]?([A-Za-z_][A-Za-z0-9_]*)=/.exec(token);
    if (match && RISKY_ENV.test(match[1]!.toUpperCase())) return match[1]!;
  }
  return null;
}

/**
 * Picks the option for a decision. Kinds decide when the agent sends them: once before always.
 * Returns null when nothing matches, and the caller then cancels the request.
 */
export function pickPermissionOption(
  options: PermissionOption[],
  decision: PermissionDecision,
  opts: { savesPrefixRule?: boolean } = {},
): PermissionOption | null {
  // An always choice would save a prefix rule. For a command that sets a risky variable, only the once option may be
  // chosen, so the approval covers that one run.
  const usable =
    decision === "allow" && opts.savesPrefixRule
      ? options.filter((o) => o.kind !== "allow_always" && !/always/i.test(o.optionId))
      : options;
  for (const kind of KINDS[decision]) {
    const hit = usable.find((o) => o.kind === kind);
    if (hit) return hit;
  }
  if (usable.some((o) => o.kind)) return null;
  return usable.find((o) => LEGACY_IDS[decision].test(o.optionId)) ?? null;
}
