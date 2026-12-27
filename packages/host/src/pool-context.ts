import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import { formatCrossBotFeedContext } from "./feed/feed-context.js";
import { readRepoMemory } from "./repo-memory.js";
import { readAgentProfiles } from "./agent-profile.js";
import { discoverSkills } from "./skill-loader.js";
import { buildRepoMap } from "./pool-repomap.js";
import { loadScopedRules } from "./pool-rules.js";
import { readIdeFlowContext } from "./ide-flow.js";
import { lockedRepo } from "./workspace-lock.js";
import { listLedgerRows, type LedgerRow } from "./ledger.js";

export const LEDGER_PROMPT_MAX_ROWS = 8;
export const LEDGER_PROMPT_MAX_CHARS = 1200;

/** Format active ledger rows for worker prompt injection: newest first, <=8 rows, <=1,200 chars (S87-07). */
export function formatLedgerPromptBlock(rows?: readonly LedgerRow[]): string {
  const source =
    rows ??
    (() => {
      try {
        return listLedgerRows();
      } catch {
        return [];
      }
    })();
  const active = source
    .filter((r) => r.status === "active")
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, LEDGER_PROMPT_MAX_ROWS);
  if (active.length === 0) return "";
  const header = "Active team ledger (newest first):";
  const lines: string[] = [header];
  let len = header.length;
  for (const r of active) {
    const line = `- [${r.assigneeBotId}] (${r.trigger}) ${r.brief.replace(/\s+/g, " ").trim()}`;
    const nextLen = len + 1 + line.length;
    if (nextLen > LEDGER_PROMPT_MAX_CHARS) break;
    lines.push(line);
    len = nextLen;
  }
  return lines.length > 1 ? lines.join("\n") : header.slice(0, LEDGER_PROMPT_MAX_CHARS);
}

const execFileAsync = promisify(execFile);

export type SavedPoolMessage = { role: string; content?: unknown };

const DEFAULT_ESCALATION_LADDER = [
  "venice/claude-fable-5-2",
  "venice/claude-opus-5-5",
  "venice/openai-gpt-62-astra-pro",
  "venice/deepseek-v4-pro",
  "venice/gemini-4-neon",
  "venice/claude-sonnet-5-5",
  "venice/claude-opus-4-6",
  "venice/claude-sonnet-4-6",
  "venice/openai-gpt-5-4",
  "venice/qwen3-coder-480b-a35b-instruct",
  "venice/deepseek-v3.2",
];

function loadEscalationLadder(): string[] {
  const fromEnv = process.env.IRIS_ESCALATION_LADDER?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (fromEnv?.length) return fromEnv;
  const cfgPath = join(irisDir(), "escalation-ladder.json");
  if (existsSync(cfgPath)) {
    try {
      const parsed = JSON.parse(readFileSync(cfgPath, "utf8")) as unknown;
      if (Array.isArray(parsed)) {
        const list = parsed.filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0,
        );
        if (list.length) return list;
      }
    } catch {
      /* fallback to default ladder */
    }
  }
  return DEFAULT_ESCALATION_LADDER;
}

const ESCALATION_LADDER = loadEscalationLadder();

export function irisDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

/** Compact repo snapshot (branch, dirty files, AGENTS.md rules) injected on step 1 so Venice starts informed. */
export async function buildRepoContext(root = lockedRepo().path): Promise<string> {
  const absRoot = resolve(root);
  const parts: string[] = [`Locked repo: ${absRoot}`];
  const [branchRes, statusRes, filesRes] = await Promise.all([
    execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 5_000,
    }).catch(() => null),
    execFileAsync("git", ["status", "--short"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 5_000,
    }).catch(() => null),
    execFileAsync("git", ["ls-files"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 5_000,
    }).catch(() => null),
  ]);
  if (branchRes?.stdout.trim()) parts.push(`Git branch: ${branchRes.stdout.trim()}`);
  const lines = statusRes?.stdout.trim().split(/\r?\n/).filter(Boolean) ?? [];
  if (lines.length) {
    const shown = lines.slice(0, 20).join("\n");
    const more = lines.length > 20 ? `\n…(+${lines.length - 20} more)` : "";
    parts.push(`Modified files:\n${shown}${more}`);
  }
  const tracked = filesRes?.stdout.trim().split(/\r?\n/).filter(Boolean) ?? [];
  if (tracked.length) {
    const sample = tracked.slice(0, 60).join(", ");
    const more = tracked.length > 60 ? ` …(+${tracked.length - 60} more)` : "";
    parts.push(`Repo files (${tracked.length}): ${sample}${more}`);
  }
  const globalAgentsPath = join(irisDir(), "AGENTS.md");
  if (existsSync(globalAgentsPath)) {
    try {
      const globalRules = readFileSync(globalAgentsPath, "utf8").trim().slice(0, 2400);
      if (globalRules) parts.push(`Global rules (~/.iris/AGENTS.md):\n${globalRules}`);
    } catch {
      /* ignore */
    }
  }
  const agentsPath = join(absRoot, "AGENTS.md");
  if (existsSync(agentsPath)) {
    try {
      const rules = expandRuleImports(readFileSync(agentsPath, "utf8").trim(), absRoot).slice(
        0,
        6000,
      );
      if (rules) parts.push(`Repo rules (AGENTS.md excerpt):\n${rules}`);
    } catch {
      /* ignore */
    }
  }
  const claudeRules = claudeRulesExcerpt(absRoot);
  if (claudeRules) parts.push(claudeRules);
  const mem = readRepoMemory(absRoot);
  if (mem) parts.push(`Saved project memory:\n${mem}`);
  const profiles = readAgentProfiles({ repoRoot: absRoot });
  if (profiles) parts.push(profiles);
  const skills = [...discoverSkills(absRoot)].sort((a, b) => a.name.localeCompare(b.name));
  if (skills.length) {
    parts.push(
      `Available SKILL.md packages (use load_skill to read):\n${skills
        .map((s) => `- ${s.name}: ${s.description}`)
        .join("\n")}`,
    );
  }
  const map = await buildRepoMap(absRoot).catch(() => "");
  if (map) parts.push(`PageRank repo map (key files & exported symbols):\n${map}`);
  const scopedRules = loadScopedRules(absRoot, tracked.slice(0, 500));
  if (scopedRules) parts.push(`Scoped workspace rules (.iris/rules/*.mdc):\n${scopedRules}`);
  const ideFlow = await readIdeFlowContext().catch(() => "");
  if (ideFlow) parts.push(`Active IDE flow:\n${ideFlow}`);
  const ledgerBlock = formatLedgerPromptBlock();
  if (ledgerBlock) parts.push(ledgerBlock);
  const feedBlock = formatCrossBotFeedContext({ currentRepo: basename(absRoot) });
  if (feedBlock) parts.push(feedBlock);
  return parts.join("\n\n");
}

/** Each Claude rule file is cut to this many characters, and the whole excerpt to CLAUDE_RULES_BUDGET (A-063). */
function expandRuleImports(text: string, absRoot: string): string {
  return text.replace(/^@([A-Za-z0-9._/-]+\.(?:md|mdc|txt))\s*$/gm, (_m, relPath: string) => {
    const clean = relPath.replace(/\\/g, "/");
    if (clean.includes("..") || clean.startsWith("/")) return _m;
    const abs = join(absRoot, clean);
    if (!existsSync(abs)) return _m;
    try {
      return readFileSync(abs, "utf8").trim().slice(0, 2000);
    } catch {
      return _m;
    }
  });
}

const CLAUDE_RULE_CHARS = 2400;
const CLAUDE_RULES_BUDGET = 6000;

/**
 * The rules a Claude Code repo keeps: CLAUDE.md, then the markdown files in .claude/rules, in name order (A-063).
 * Each file is cut to CLAUDE_RULE_CHARS, and the excerpt stops at CLAUDE_RULES_BUDGET.
 */
export function claudeRulesExcerpt(absRoot: string): string {
  const parts: string[] = [];
  let budget = CLAUDE_RULES_BUDGET;
  // The label, the colon and the separator after the part count against the budget too.
  const add = (label: string, text: string) => {
    const room = Math.min(CLAUDE_RULE_CHARS, budget - label.length - 6);
    const cut = room > 0 ? text.trim().slice(0, room) : "";
    if (!cut) return;
    parts.push(`${label}:\n${cut}`);
    budget -= label.length + cut.length + 6;
  };
  try {
    const claudePath = join(absRoot, "CLAUDE.md");
    if (existsSync(claudePath))
      add("Repo rules (CLAUDE.md excerpt)", readFileSync(claudePath, "utf8"));
  } catch {
    /* ignore an unreadable file */
  }
  try {
    const rulesDir = join(absRoot, ".claude", "rules");
    if (existsSync(rulesDir)) {
      const names = readdirSync(rulesDir)
        .filter((n) => n.toLowerCase().endsWith(".md"))
        .sort()
        .slice(0, 20);
      for (const name of names) {
        if (budget <= 0) break;
        add(`Repo rule (.claude/rules/${name})`, readFileSync(join(rulesDir, name), "utf8"));
      }
    }
  } catch {
    /* ignore an unreadable folder */
  }
  return parts.join("\n\n");
}

const MAX_SESSION_CHATS = 40;
export const MAX_SESSION_MESSAGES = 500;

/** Load persisted multi-turn Venice pool sessions from ~/.iris/pool-sessions.json. */
export function loadPoolSessions(): Map<string, SavedPoolMessage[]> {
  const out = new Map<string, SavedPoolMessage[]>();
  const file = join(irisDir(), "pool-sessions.json");
  if (!existsSync(file)) return out;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, SavedPoolMessage[]>;
    for (const [k, v] of Object.entries(raw || {})) {
      if (Array.isArray(v)) out.set(k, v.slice(-MAX_SESSION_MESSAGES));
    }
  } catch {
    /* ignore corrupt file */
  }
  return out;
}

/** Persist Venice pool sessions to ~/.iris/pool-sessions.json. */
export function persistPoolSessions(sessions: Map<string, SavedPoolMessage[]>): void {
  try {
    const dir = irisDir();
    mkdirSync(dir, { recursive: true });
    const entries = [...sessions.entries()].slice(-MAX_SESSION_CHATS);
    const obj: Record<string, SavedPoolMessage[]> = {};
    for (const [k, v] of entries) obj[k] = v.slice(-MAX_SESSION_MESSAGES);
    writeFileSync(join(dir, "pool-sessions.json"), JSON.stringify(obj, null, 2), "utf8");
  } catch {
    /* ignore */
  }
}

/** Pick a stronger Venice model for mid-turn escalation after consecutive tool failures. */
export function pickEscalationModel(
  currentModel: string,
  availableModels: string[],
  tried: ReadonlySet<string>,
): string | null {
  const avail = new Set(availableModels);
  const currentIdx = ESCALATION_LADDER.indexOf(currentModel);
  for (let i = 0; i < ESCALATION_LADDER.length; i += 1) {
    const cand = ESCALATION_LADDER[i]!;
    if (cand === currentModel || tried.has(cand)) continue;
    // Only escalate upward (lower index = stronger); if current isn't on the ladder, any ladder model is an upgrade.
    if (currentIdx !== -1 && i >= currentIdx) continue;
    if (avail.size === 0 || avail.has(cand)) return cand;
  }
  return null;
}
