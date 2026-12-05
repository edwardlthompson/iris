// "Branch this chat": offered only on agents that advertised session/fork (the host reports which).
/** True when the host said the active agent can branch a chat. Unknown or absent means no. */
export function canBranch(caps, leg) {
  return Boolean(caps && leg && caps[leg] === true);
}

/** The line shown after the host answers a branch request. */
export function branchStatus(ack, repoName) {
  if (ack && ack.ok) return `Branch ready in ${repoName || "locked repo"}. Your next message continues from here.`;
  return (ack && ack.reason) || "This agent cannot branch a chat.";
}
