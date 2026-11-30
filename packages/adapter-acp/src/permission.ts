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

/**
 * Picks the option for a decision. Kinds decide when the agent sends them: once before always.
 * Returns null when nothing matches, and the caller then cancels the request.
 */
export function pickPermissionOption(
  options: PermissionOption[],
  decision: PermissionDecision,
): PermissionOption | null {
  for (const kind of KINDS[decision]) {
    const hit = options.find((o) => o.kind === kind);
    if (hit) return hit;
  }
  if (options.some((o) => o.kind)) return null;
  return options.find((o) => LEGACY_IDS[decision].test(o.optionId)) ?? null;
}
