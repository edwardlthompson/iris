import type { ApprovalLevel } from "./approval-ladder.js";

/** OpenAI Codex CLI ACP spec so Codex can act as a full headless CLI leg alongside Cursor, Antigravity, and Grok. */
export function codexSpec(command: string) {
  return {
    id: "codex" as const,
    label: "OpenAI Codex",
    command,
    args: ["acp"],
    authMethodId: null,
    modeFor: (level: ApprovalLevel) =>
      level === "ask" || level === "ultra" ? "suggest" : "full-auto",
    limits: {
      ask: "Suggest mode: Codex proposes edits and commands before applying them.",
      ultra: "Suggest mode: Codex proposes every edit and command for approval.",
    },
  };
}
