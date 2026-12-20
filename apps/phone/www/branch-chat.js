// "Branch this chat": offered only on agents that advertised session/fork (the host reports which).
/** True when the host said the active agent can branch a chat. Unknown or absent means no. */
export function canBranch(caps, leg) {
  return Boolean(caps && leg && caps[leg] === true);
}

/**
 * The branch a reply offers, or null. A reply can be branched only when the host gave it a message id and said its
 * leg can fork. Pure.
 */
export function branchTargetOf(item, caps) {
  const branch = item?.branch;
  if (!branch || !branch.atMessageId || !canBranch(caps, branch.leg)) return null;
  return { leg: branch.leg, atMessageId: branch.atMessageId };
}

/** The line shown after the host answers a branch request. */
export function branchStatus(ack, repoName) {
  if (ack && ack.ok) return `Branch ready in ${repoName || "locked repo"}. Your next message continues from here.`;
  return (ack && ack.reason) || "This agent cannot branch a chat.";
}
