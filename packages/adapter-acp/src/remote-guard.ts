/**
 * Antigravity CLI 1.5.29 and newer refuse sign-in, sign-out and plan switches sent over Remote Control, so a remote
 * client cannot lock the host out of its own login. Iris does not send those requests to such an agent.
 */

/** The first Antigravity release that refuses them. */
const REFUSES_FROM = [1, 5, 29] as const;

/**
 * True when a dotted version is at least the floor. A missing or non-numeric part counts as 0, and a build suffix
 * such as "-beta.2" is ignored.
 */
export function atLeast(version: string, floor: readonly number[]): boolean {
  const parts = version.split(/[.+-]/).map((part) => Number.parseInt(part, 10));
  for (let i = 0; i < floor.length; i += 1) {
    const have = Number.isFinite(parts[i]) ? (parts[i] as number) : 0;
    const want = floor[i] as number;
    if (have !== want) return have > want;
  }
  return true;
}

/** The agent's own name and version, from initialize. */
export type AgentIdentity = { name: string; version: string };

/** True when the agent is Antigravity at or above a version floor. Another agent, or no identity, is false. */
export function antigravityAtLeast(
  identity: AgentIdentity | null | undefined,
  floor: readonly number[],
): boolean {
  if (!identity || !/antigravity|\bagy\b/i.test(identity.name)) return false;
  return atLeast(identity.version, floor);
}

/** True when the agent is Antigravity 1.5.29 or newer, which refuses sign-in and plan switches sent remotely. */
export function refusesRemoteSignInAndPlan(identity: AgentIdentity | null | undefined): boolean {
  return antigravityAtLeast(identity, REFUSES_FROM);
}

/** True for a plan mode. Switching to or from plan is one of the requests Antigravity 1.5.29 refuses remotely. */
export function isPlanModeId(modeId: string): boolean {
  return /\bplan\b/i.test(modeId);
}
