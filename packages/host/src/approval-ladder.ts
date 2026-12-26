/**
 * The approval ladder for command-line legs: how much an agent may do before the phone is asked.
 * Turbo is the most autonomous level, Ultra safe the most careful. Pure rules, no I/O.
 */
export const APPROVAL_LEVELS = ["turbo", "auto", "ask", "ultra"] as const;
export type ApprovalLevel = (typeof APPROVAL_LEVELS)[number];

export const DEFAULT_APPROVAL_LEVEL: ApprovalLevel = "ask";

export const APPROVAL_LABELS: Record<ApprovalLevel, string> = {
  turbo: "Turbo (YOLO)",
  auto: "Auto",
  ask: "Ask",
  ultra: "Ultra safe",
};

export const APPROVAL_HINTS: Record<ApprovalLevel, string> = {
  turbo: "Runs everything without asking.",
  auto: "Runs reads and edits. Asks before commands, network, delete, move and other tools.",
  ask: "Runs reads. Asks before edits, commands, network, delete, move and other tools.",
  ultra: "Asks before every tool use, reads included.",
};

/** Tool kinds as the Agent Client Protocol names them. Anything else counts as "other". */
const KNOWN_KINDS = [
  "read",
  "search",
  "think",
  "edit",
  "delete",
  "move",
  "execute",
  "fetch",
  "other",
] as const;
export type ToolKind = (typeof KNOWN_KINDS)[number];

const ASKED: Record<ApprovalLevel, ReadonlySet<ToolKind>> = {
  turbo: new Set<ToolKind>(),
  auto: new Set<ToolKind>(["execute", "fetch", "delete", "move", "other"]),
  ask: new Set<ToolKind>(["edit", "execute", "fetch", "delete", "move", "other"]),
  ultra: new Set<ToolKind>(KNOWN_KINDS),
};

export function toolKind(raw: string | undefined | null): ToolKind {
  return (KNOWN_KINDS as readonly string[]).includes(raw ?? "") ? (raw as ToolKind) : "other";
}

/** True when the phone must answer before this tool request runs. */
export function needsPhoneApproval(
  level: ApprovalLevel,
  rawKind: string | undefined | null,
): boolean {
  return ASKED[level].has(toolKind(rawKind));
}

/** The kind each bot tool counts as. A command, a network call and an MCP call ask at Auto and Ask, as a command does. Memory notes are the bot's own, so they count as thinking. */
const BOT_TOOL_KINDS = new Map<string, ToolKind>([
  ["read_file", "read"],
  ["list_bots", "read"],
  ["mcp_list", "read"],
  ["list_files", "search"],
  ["grep_search", "search"],
  ["find_symbol", "search"],
  // Read-only tools change nothing, so a scheduled run must not stop at them (a list_repos call held one).
  ["list_repos", "read"],
  ["git_diff", "read"],
  ["load_skill", "read"],
  ["inspect_document", "read"],
  ["semantic_search", "search"],
  ["get_outline", "search"],
  ["find_references", "search"],
  ["edit_file", "edit"],
  ["ast_rewrite", "edit"],
  ["write_file", "edit"],
  ["propose_patch", "edit"],
  ["create_document", "edit"],
  ["generate_image", "edit"],
  ["delete_file", "delete"],
  ["propose_command", "execute"],
  ["mcp_call", "execute"],
  ["web_search", "fetch"],
  ["web_fetch", "fetch"],
  ["save_memory", "think"],
  ["update_plan", "think"],
  ["ask_bot", "other"],
  ["spawn_subagents", "other"],
  // Connectors. Reads of mail, calendars and GitHub run at Ask; a draft is an edit; a new event is an
  // outgoing change, so it asks like other tools at Auto.
  ["mail_search", "read"],
  ["gmail_search", "read"],
  ["calendar_events", "read"],
  ["github_items", "read"],
  ["mail_draft", "edit"],
  ["calendar_add_event", "other"],
  // A GitHub comment or a new PR is visible to others, so it asks at Ask and Auto (BUILD_PLAN #7).
  ["github_comment", "other"],
  ["github_pr_create", "other"],
  ["linear_issues", "read"],
  ["linear_create_issue", "other"],
  ["linear_comment", "other"],
  ["notion_search", "read"],
  ["notion_read_page", "read"],
  ["notion_append_page", "other"],
  ["mcp_http_list_tools", "read"],
  ["mcp_http_call", "other"],
  ["connector_read", "read"],
  ["connector_list", "read"],
  ["connector_send", "other"],
  ["connector_draft", "edit"],
  ["connector_create", "other"],
  ["connector_delete", "delete"],
  ["ledger_list", "read"],
  ["ledger_audit", "read"],
  ["ledger_save", "edit"],
  ["delegate_run", "edit"],
  ["delegate_now", "other"],
  ["review_worker", "read"],
]);

/** Per-action connector approval classification (B-056): reads run at Ask, drafts are edits, sends/mutations ask at Auto & Ask. */
export function connectorActionApprovalKind(action: string): ToolKind {
  const a = String(action || "").toLowerCase();
  if (/^(read|list|search|get|fetch)/.test(a)) return "read";
  if (/^(draft|update|edit)/.test(a)) return "edit";
  if (/^(delete|remove)/.test(a)) return "delete";
  return "other";
}

/** The tool kind of one bot tool, by name. A name the map does not know counts as other. */
export function botToolKind(name: string | undefined | null): ToolKind {
  return BOT_TOOL_KINDS.get(name ?? "") ?? "other";
}

export function parseApprovalLevel(value: unknown): ApprovalLevel | null {
  return (APPROVAL_LEVELS as readonly unknown[]).includes(value) ? (value as ApprovalLevel) : null;
}
