import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const HARD_DENY_PATTERNS = [
  /\brm\s+-(?:rf|fr)\s+(?:\/|~|\*|\.\.)(?:\s|$)/i,
  /\b(?:mkfs|format\s+[a-z]:|dd\s+if=)/i,
  /\bgit\s+push\s+--force\b.*\b(?:main|master)\b/i,
  /\bdrop\s+(?:database|table)\b/i,
];

export interface PermissionsConfig {
  /** Command prefixes that run without asking. */
  allow?: string[];
  /** Command text fragments that are refused. */
  deny?: string[];
  /** Rules for the edit tools and MCP calls: "tool" for every target, or "tool:prefix" for targets that start with prefix. */
  tools?: { allow?: string[]; deny?: string[] };
  /** Hosts a command may reach. Unset means no host limit. Loopback is always allowed. */
  network?: { allow?: string[] };
}

/** The tools that the rule resolver and the PreToolUse and PostToolUse hooks cover, besides commands. */
export const RULED_TOOLS = [
  "write_file",
  "edit_file",
  "delete_file",
  "mcp_call",
  "propose_patch",
  "atomic_edit",
  "ast_rewrite",
  "shell_session",
  "browser_action",
  "device_action",
  "git_helper",
  "notebook_edit",
  "lsp_symbol",
] as const;

export type PolicyDecision = { decision: "allow" | "ask" | "deny"; reason?: string };

/** Reads .iris/permissions.json. A missing or malformed file counts as no rules. */
export function readPermissions(repoRoot: string): PermissionsConfig | null {
  const permFile = join(resolve(repoRoot), ".iris", "permissions.json");
  if (!existsSync(permFile)) return null;
  try {
    const parsed = JSON.parse(readFileSync(permFile, "utf8")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as PermissionsConfig)
      : null;
  } catch {
    return null;
  }
}

/** A rule list as strings, with empty entries dropped. A value that is not a list counts as empty. */
function ruleList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string" && v.length > 0)
    : [];
}

/** Hosts a command reaches: the host of each http or https URL, and the host of each git@host: address. */
export function networkHostsIn(command: string): string[] {
  const hosts = new Set<string>();
  for (const m of command.matchAll(/https?:\/\/([^/\s"'`<>()\\?#]+)/gi)) {
    const authority = (m[1] ?? "").replace(/^[^@]*@/, "");
    const host = authority.startsWith("[")
      ? authority.slice(1, authority.indexOf("]"))
      : authority.replace(/:\d+$/, "");
    if (host) hosts.add(host.toLowerCase());
  }
  for (const m of command.matchAll(/\bgit@([a-z0-9.-]+):/gi)) hosts.add((m[1] ?? "").toLowerCase());
  return [...hosts];
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/** True when a host is on the allowlist. "*.example.com" covers its subdomains and example.com itself. */
export function hostAllowed(host: string, allow: string[]): boolean {
  const h = host.toLowerCase();
  if (LOOPBACK_HOSTS.has(h)) return true;
  return allow.some((entry) => {
    const e = entry.toLowerCase();
    if (e.startsWith("*.")) {
      const base = e.slice(2);
      return h === base || h.endsWith(`.${base}`);
    }
    return h === e;
  });
}

/**
 * The reason the agent's browser may not open this page, or null when it may (A-095). It uses the same host list as
 * commands: `network.allow` in .iris/permissions.json. An unset or empty list is no limit, and loopback is always allowed.
 */
export function browserUrlDenial(url: string, repoRoot: string): string | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return "Rejected: url is not a valid address.";
  }
  if (!host) return "Rejected: url is not a valid address.";
  const allow = ruleList(readPermissions(repoRoot)?.network?.allow);
  if (allow.length === 0) return null;
  if (hostAllowed(host, allow)) return null;
  return `Host ${host} is not on the network allowlist in .iris/permissions.json`;
}

/** The target a rule is matched against: a path, with its repo name in front when it has one, or server.tool for an MCP call. */
export function toolRuleTarget(tool: string, args: Record<string, unknown>): string {
  if (tool === "mcp_call") return `${String(args.server ?? "")}.${String(args.tool ?? "")}`;
  const repo = typeof args.repo === "string" && args.repo ? `${args.repo}/` : "";
  return `${repo}${normalizeRulePath(String(args.path ?? ""))}`;
}

function normalizeRulePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^(\.\/)+/, "");
}

function wildcardToRegExp(pattern: string): RegExp {
  const esc = pattern
    .split("**")
    .map((part) =>
      part
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, "[^/]*")
        .replace(/\?/g, "."),
    )
    .join(".*");
  return new RegExp(`^${esc}$`, "i");
}

function cmdWildcardToRegExp(pattern: string): RegExp {
  const esc = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${esc}$`, "i");
}

/** One rule resolver for the edit tools and MCP calls: a deny wins, then an allow skips the question. Supports prefix and glob (`*`, `**`, `?`). */
export function evaluateToolPolicy(tool: string, target: string, repoRoot: string): PolicyDecision {
  const cfg = readPermissions(repoRoot);
  const normTarget = normalizeRulePath(target).toLowerCase();
  const matches = (rule: string): boolean => {
    if (rule === tool) return true;
    if (!rule.startsWith(`${tool}:`)) return false;
    const pat = normalizeRulePath(rule.slice(tool.length + 1)).toLowerCase();
    if (pat.includes("*") || pat.includes("?")) return wildcardToRegExp(pat).test(normTarget);
    return normTarget.startsWith(pat);
  };
  const denied = ruleList(cfg?.tools?.deny).find(matches);
  if (denied)
    return { decision: "deny", reason: `Denied by .iris/permissions.json rule: ${denied}` };
  if (ruleList(cfg?.tools?.allow).some(matches)) return { decision: "allow" };
  return { decision: "ask" };
}

export function evaluateCommandPolicy(command: string, repoRoot: string): PolicyDecision {
  const cmd = String(command || "").trim();
  for (const re of HARD_DENY_PATTERNS) {
    if (re.test(cmd)) {
      return { decision: "deny", reason: `Blocked dangerous command matching ${re.source}` };
    }
  }
  const cfg = readPermissions(repoRoot);
  if (cfg) {
    const denyPat = ruleList(cfg.deny).find((pat) =>
      pat.includes("*") || pat.includes("?")
        ? cmdWildcardToRegExp(pat).test(cmd)
        : cmd.toLowerCase().includes(pat.toLowerCase()),
    );
    if (denyPat)
      return { decision: "deny", reason: `Denied by .iris/permissions.json rule: ${denyPat}` };
    const netAllow = ruleList(cfg.network?.allow);
    if (netAllow.length) {
      const unlisted = networkHostsIn(cmd).find((host) => !hostAllowed(host, netAllow));
      if (unlisted) {
        return {
          decision: "deny",
          reason: `Host ${unlisted} is not on the network allowlist in .iris/permissions.json`,
        };
      }
    }
    const allowPat = ruleList(cfg.allow).find((pat) =>
      pat.includes("*") || pat.includes("?")
        ? cmdWildcardToRegExp(pat).test(cmd)
        : cmd.toLowerCase().startsWith(pat.toLowerCase()),
    );
    if (allowPat) return { decision: "allow" };
  }
  return { decision: "ask" };
}

/** The hook events the runtime runs. The phone's Repo rules sheet accepts only these names. */
export const HOOK_EVENTS = [
  "PreToolUse",
  "PostToolUse",
  "UserPromptSubmit",
  "Stop",
  "SessionStart",
  "SessionEnd",
  "PreCompact",
  "SubagentStart",
  "SubagentStop",
  "Notification",
  "PermissionRequest",
  "WorktreeCreate",
  "WorktreeRemove",
] as const;

/** A failing hook stops the step only for these events: the tool call or the prompt it guards (A-080). */
const BLOCKING_HOOK_EVENTS: ReadonlySet<HookEventName> = new Set<HookEventName>([
  "PreToolUse",
  "UserPromptSubmit",
]);
export type HookEventName = (typeof HOOK_EVENTS)[number];

const OWNER_RULE_FILE = /(?:^|\/)\.iris\/(?:permissions|hooks)\.json$/i;

/** True for the two rule files the owner edits from the phone. The agent may not change them, from any tool. */
export function isOwnerRulesPath(target: string): boolean {
  return OWNER_RULE_FILE.test(normalizeRulePath(target));
}

export interface LifecycleHookResult {
  blocked: boolean;
  message?: string;
  updatedArgs?: Record<string, unknown>;
  updatedOutput?: string;
  additionalContext?: string;
}

/** Run optional repo lifecycle hooks from .iris/hooks.json; supports blocking, rewriting args/output, and injecting context. */
export async function runLifecycleHook(
  event: HookEventName,
  payload: Record<string, unknown>,
  repoRoot: string,
): Promise<LifecycleHookResult> {
  const irisHooksFile = join(resolve(repoRoot), ".iris", "hooks.json");
  const cursorHooksFile = join(resolve(repoRoot), ".cursor", "hooks.json");
  const hooksFile = existsSync(irisHooksFile) ? irisHooksFile : cursorHooksFile;
  if (!existsSync(hooksFile)) return { blocked: false };
  try {
    const raw = JSON.parse(readFileSync(hooksFile, "utf8")) as Record<string, unknown>;
    const rawEntry = raw[event] ?? (raw.hooks as Record<string, unknown> | undefined)?.[event];
    const cmds = Array.isArray(rawEntry)
      ? rawEntry
          .map((item) =>
            typeof item === "string"
              ? item
              : item &&
                  typeof item === "object" &&
                  typeof (item as { command?: unknown }).command === "string"
                ? (item as { command: string }).command
                : "",
          )
          .filter(Boolean)
      : [];
    const merged: LifecycleHookResult = { blocked: false };
    for (const cmd of cmds.slice(0, 4)) {
      const shell = process.platform === "win32" ? "powershell.exe" : "sh";
      const args = process.platform === "win32" ? ["-NoProfile", "-Command", cmd] : ["-c", cmd];
      const { stdout } = await execFileAsync(shell, args, {
        cwd: resolve(repoRoot),
        windowsHide: true,
        timeout: 5_000,
        env: {
          ...process.env,
          IRIS_HOOK_EVENT: event,
          IRIS_HOOK_PAYLOAD: JSON.stringify(payload).slice(0, 4000),
        },
      });
      const out = (stdout || "").trim();
      if (out.startsWith("{")) {
        try {
          const parsed = JSON.parse(out) as Record<string, unknown>;
          if (parsed.blocked === true && BLOCKING_HOOK_EVENTS.has(event)) {
            return { blocked: true, message: String(parsed.message || "Blocked by hook") };
          }
          if (parsed.updatedArgs && typeof parsed.updatedArgs === "object") {
            merged.updatedArgs = {
              ...(merged.updatedArgs ?? {}),
              ...(parsed.updatedArgs as Record<string, unknown>),
            };
          }
          if (typeof parsed.updatedOutput === "string") {
            merged.updatedOutput = parsed.updatedOutput;
          }
          if (typeof parsed.additionalContext === "string" && parsed.additionalContext.trim()) {
            merged.additionalContext = merged.additionalContext
              ? `${merged.additionalContext}\n${parsed.additionalContext}`
              : parsed.additionalContext;
          }
        } catch {
          /* ignore non-JSON stdout */
        }
      }
    }
    return merged;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { blocked: BLOCKING_HOOK_EVENTS.has(event), message: msg.slice(0, 300) };
  }
}

const AUTO_SAFE_READ_TOOLS = new Set([
  "read_file",
  "grep_search",
  "list_dir",
  "find_by_name",
  "semantic_search",
  "repo_map",
  "inspect_document",
  "mcp_list",
]);

/** Auto-mode classifier (A-083): approves safe read-only inspection calls and defers writes/commands. */
export function autoClassifyReadOnlyTool(toolName: string): {
  decision: "allow" | "ask";
  reason: string;
} {
  const clean = String(toolName || "").trim();
  if (AUTO_SAFE_READ_TOOLS.has(clean)) {
    return { decision: "allow", reason: `Read-only tool ${clean} auto-approved` };
  }
  return {
    decision: "ask",
    reason: `Mutating or external tool ${clean} requires approval/policy check`,
  };
}
