/**
 * Subagent roles (A-039). A worker's role sets the tools it may use. The explore and plan workers are read-only: the
 * model is not offered a tool that changes files or runs a command, and such a call is refused if the model makes it
 * anyway. A role that is not in the list is only a label, and its worker keeps every tool, as it did before.
 */

export const SUBAGENT_ROLES: Readonly<Record<string, { readOnly: boolean; guide: string }>> = {
  explore: {
    readOnly: true,
    guide: "Find and read code. Change nothing, and run no command that changes anything.",
  },
  plan: {
    readOnly: true,
    guide: "Work out a plan from the code. Read and search; change nothing.",
  },
  general: { readOnly: false, guide: "" },
};

export type SubagentRole = { label: string; readOnly: boolean; guide: string };

/** The role a worker runs with. An unknown or empty role keeps its text as the label, or gets "Worker N". */
export function resolveSubagentRole(role: string | undefined, index: number): SubagentRole {
  const raw = String(role ?? "").trim();
  const key = raw.toLowerCase();
  // hasOwnProperty, so a role named like a JavaScript property ("constructor") is not taken as a known role.
  if (Object.prototype.hasOwnProperty.call(SUBAGENT_ROLES, key)) {
    const spec = SUBAGENT_ROLES[key] ?? { readOnly: false, guide: "" };
    return { label: key, readOnly: spec.readOnly, guide: spec.guide };
  }
  return { label: raw.slice(0, 80) || `Worker ${index + 1}`, readOnly: false, guide: "" };
}
