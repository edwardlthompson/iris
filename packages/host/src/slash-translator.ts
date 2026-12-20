/**
 * Unified Slash Translator (P4): maps muscle-memory commands from Cursor, Claude Code, Antigravity,
 * and Codex (`/compact`, `/review`, `/model`, `/clear`, `/diff`, `/import`) into canonical Iris actions.
 */

export type TranslatedSlash =
  | { kind: "rewrite"; from: string; to: string; note: string }
  | {
      kind: "mode";
      from: string;
      mode: "review" | "plan" | "debug" | "ask";
      prompt: string;
      note: string;
    }
  | {
      kind: "ui";
      from: string;
      action: "new_chat" | "model_sheet" | "diff_review" | "import_sheet";
      arg: string;
      note: string;
    };

/** What /security-review asks the reviewer to check, in read-only Review mode (A-034). */
const SECURITY_REVIEW_PROMPT =
  "Security review of the uncommitted git diff. Look for injection, path traversal, secrets or keys in code, weak authentication or authorization, unsafe shell or network calls, and new dependencies. Report each finding with its file and line, and say how certain each finding is.";

export const BUILTIN_SLASH_ALIASES: readonly { name: string; description: string }[] = [
  {
    name: "compact",
    description: "Save session state checkpoint (alias for /save-state across all legs)",
  },
  { name: "review", description: "Audit the current git diff in read-only Review mode" },
  {
    name: "security-review",
    description: "Audit the current git diff for security risks in read-only Review mode",
  },
  { name: "model", description: "Switch model or open the Model picker (/model <name>)" },
  { name: "clear", description: "Start a fresh chat in the locked repository" },
  { name: "diff", description: "Open the swipeable Diff Deck & Checkpoint sheet" },
  { name: "import", description: "Scan signed-in CLIs, workspace rules, and MCP configs" },
];

const CALL_RE = /^\/([a-z0-9][a-z0-9-]*)(?:\s+([\s\S]*))?$/i;

/** Translate cross-tool slash habits into canonical Iris behavior, or return null when no alias applies. */
export function translateSlashHabit(raw: string): TranslatedSlash | null {
  const m = CALL_RE.exec(String(raw ?? "").trim());
  if (!m) return null;
  const cmd = (m[1] ?? "").toLowerCase();
  const args = (m[2] ?? "").trim();

  if (cmd === "compact") {
    return {
      kind: "rewrite",
      from: "compact",
      to: args ? `/save-state ${args}` : "/save-state",
      note: "Translated /compact → /save-state checkpoint",
    };
  }
  if (cmd === "review") {
    return {
      kind: "mode",
      from: "review",
      mode: "review",
      prompt:
        args || "Review the uncommitted git diff for bugs, security risks, and missing tests.",
      note: "Switched to read-only Review mode",
    };
  }
  if (cmd === "security-review") {
    return {
      kind: "mode",
      from: "security-review",
      mode: "review",
      prompt: `${SECURITY_REVIEW_PROMPT}${args ? ` Focus on: ${args}` : ""}`,
      note: "Switched to read-only Review mode for a security review",
    };
  }
  if (cmd === "model") {
    return {
      kind: "ui",
      from: "model",
      action: "model_sheet",
      arg: args,
      note: args ? `Select model matching "${args}"` : "Open Model picker",
    };
  }
  if (cmd === "clear" || cmd === "reset") {
    return { kind: "ui", from: cmd, action: "new_chat", arg: "", note: "Start a new chat" };
  }
  if (cmd === "diff") {
    return {
      kind: "ui",
      from: "diff",
      action: "diff_review",
      arg: "",
      note: "Open Diff Review & Checkpoints",
    };
  }
  if (cmd === "import") {
    return {
      kind: "ui",
      from: "import",
      action: "import_sheet",
      arg: "",
      note: "Open Workspace & CLI Importer",
    };
  }
  return null;
}
