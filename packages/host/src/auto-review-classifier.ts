export type AutoReviewVerdict = {
  decision: "allow" | "ask" | "deny";
  risk: "low" | "medium" | "high" | "critical";
  reason: string;
};

const CRITICAL_DENY: Array<[RegExp, string]> = [
  [
    /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(?:\/|~|\*|\.\.)(?:\s|$)/i,
    "Recursive delete outside workspace",
  ],
  [
    /\b(?:curl|wget|iwr|invoke-webrequest)\b[^|]*\|\s*(?:sh|bash|pwsh|powershell|iex)\b/i,
    "Pipe remote script directly to shell",
  ],
  [/\bgit\s+push\s+(?:--force|-f)\b.*\b(?:main|master)\b/i, "Force-push to main/master"],
  [/\b(?:mkfs|diskpart|format\s+[a-z]:|reg\s+delete\s+hklm)\b/i, "Destructive system command"],
];

const HIGH_RISK_ASK: Array<[RegExp, string]> = [
  [/\bgit\s+push\b/i, "Pushes commits to a remote repository"],
  [/\b(?:npm|pnpm|cargo|pip|twine)\s+publish\b/i, "Publishes a package externally"],
  [
    /\b(?:docker|kubectl|terraform|az|aws|gcloud)\s+(?:delete|destroy|apply|rm)\b/i,
    "Mutates infrastructure or cloud state",
  ],
  [/\b(?:env|printenv|setx|keychain|credential)\b/i, "Reads or modifies secrets/environment"],
  [/\b(?:chmod|chown|icacls|sudo|runas)\b/i, "Changes privileges or file ownership"],
];

const SAFE_READ_CMDS =
  /^\s*(?:git\s+(?:status|diff|log|show|branch|rev-parse|ls-files|grep)|ls|dir|cat|type|head|tail|pwd|whoami|node\s+-v|pnpm\s+(?:test|lint|typecheck|exec\s+vitest|exec\s+tsc)|npx\s+vitest|pytest|cargo\s+(?:test|check)|go\s+(?:test|vet))\b/i;

/**
 * Deterministic Auto-Mode safety classifier for local/pool coding turns (A-050).
 * Cuts approval fatigue on safe read/test commands while gating external/destructive mutations.
 */
export function classifyToolAction(tool: string, args: Record<string, unknown>): AutoReviewVerdict {
  const t = tool.toLowerCase();
  if (
    /^(?:read_file|list_files|grep_search|semantic_search|get_outline|find_symbol|find_references|git_diff|list_repos|load_skill|mcp_list|inspect_document|update_plan|finish_turn)$/.test(
      t,
    )
  ) {
    return { decision: "allow", risk: "low", reason: "Read-only inspection tool" };
  }
  if (t === "propose_command" || t === "shell_session") {
    const cmd = String(args.command || "").trim();
    for (const [re, reason] of CRITICAL_DENY) {
      if (re.test(cmd)) return { decision: "deny", risk: "critical", reason };
    }
    for (const [re, reason] of HIGH_RISK_ASK) {
      if (re.test(cmd)) return { decision: "ask", risk: "high", reason };
    }
    if (SAFE_READ_CMDS.test(cmd) && !/[;|`$&<>]/.test(cmd)) {
      return { decision: "allow", risk: "low", reason: "Read-only or local verification command" };
    }
    return {
      decision: "ask",
      risk: "medium",
      reason: "Shell command requires confirmation in Ask mode",
    };
  }
  if (t === "delete_file") {
    return { decision: "ask", risk: "medium", reason: "Deletes a file from disk" };
  }
  if (t === "git_helper") {
    const act = String(args.action || "");
    if (act === "conflicts" || act === "review_comments") {
      return { decision: "allow", risk: "low", reason: "Read-only git query" };
    }
    return { decision: "ask", risk: "high", reason: `Git mutation: ${act}` };
  }
  if (t === "mcp_call") {
    return {
      decision: "ask",
      risk: "medium",
      reason: `External MCP call: ${args.server}.${args.tool}`,
    };
  }
  return { decision: "allow", risk: "low", reason: "Workspace-scoped tool action" };
}
