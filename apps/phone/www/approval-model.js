/**
 * The approval ladder for the command-line legs, as the phone words it. The host decides what runs;
 * this file only lists the four rungs, what each means, and what a leg cannot ask about.
 */
export const APPROVAL_LEVELS = ["turbo", "auto", "ask", "ultra"];
export const DEFAULT_APPROVAL = "ask";

export const APPROVAL_LABELS = {
  turbo: "Turbo (YOLO)",
  auto: "Auto",
  ask: "Ask",
  ultra: "Ultra safe",
};

export const APPROVAL_HINTS = {
  turbo: "Runs everything without asking.",
  auto: "Runs reads and edits. Asks before commands, network, delete, move and other tools.",
  ask: "Runs reads. Asks about the edits and commands each CLI reports.",
  ultra: "Asks before every tool use, reads included.",
};

/** What each leg cannot ask about. Matches the host's leg specs. */
export const LEG_LIMITS = {
  cursor: {
    ask: "Ask mode: reads run. Edits and commands are refused, so the phone is not asked.",
    ultra: "Same as Ask on Cursor: Ask mode blocks edits and commands. Cursor does not ask before reads.",
  },
  antigravity: {
    ask: "Plan mode: reads run and edits are refused. Shell commands still ask your phone.",
    ultra: "Same as Ask on Antigravity: Plan mode blocks edits. Antigravity does not ask before reads.",
  },
  grok: {
    auto: "Grok asks before some commands, such as writes. Plain commands run without asking.",
    ask: "Grok asks before edits and some commands. Plain commands and reads run without asking.",
    ultra: "Grok asks before edits and some commands. Plain commands and reads run without asking.",
  },
};

export function parseApprovalLevel(value) {
  return APPROVAL_LEVELS.includes(value) ? value : null;
}

/** One row per rung, for the approval sheet. `on` marks the level in use. */
export function approvalRows(current, leg) {
  const level = parseApprovalLevel(current) ?? DEFAULT_APPROVAL;
  const limits = LEG_LIMITS[leg] || {};
  return APPROVAL_LEVELS.map((id) => ({
    level: id,
    label: APPROVAL_LABELS[id],
    hint: APPROVAL_HINTS[id],
    limit: limits[id] || "",
    on: id === level,
  }));
}
