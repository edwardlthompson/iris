import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { readRepoMemory } from "./repo-memory.js";
import { readAgentProfiles } from "./agent-profile.js";
import { discoverSkills } from "./skill-loader.js";
import { buildRepoMap } from "./pool-repomap.js";
import { loadScopedRules } from "./pool-rules.js";
import { readIdeFlowContext } from "./ide-flow.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type SavedPoolMessage = { role: string; content?: unknown };

const ESCALATION_LADDER = [
  "venice/claude-fable-5-2",
  "venice/claude-opus-5-5",
  "venice/openai-gpt-62-astra-pro",
  "venice/deepseek-v4-pro",
  "venice/gemini-4-neon",
  "venice/claude-sonnet-5-5",
];

function irisDir(): string {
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
  const agentsPath = join(absRoot, "AGENTS.md");
  if (existsSync(agentsPath)) {
    try {
      const rules = readFileSync(agentsPath, "utf8").trim().slice(0, 2400);
      if (rules) parts.push(`Repo rules (AGENTS.md excerpt):\n${rules}`);
    } catch {
      /* ignore */
    }
  }
  const mem = readRepoMemory(absRoot);
  if (mem) parts.push(`Saved project memory:\n${mem}`);
  const profiles = readAgentProfiles({ repoRoot: absRoot });
  if (profiles) parts.push(profiles);
  const skills = discoverSkills(absRoot);
  if (skills.length) {
    parts.push(
      `Available SKILL.md packages (use load_skill to read):\n${skills
        .slice(0, 20)
        .map((s) => `- ${s.name}: ${s.description}`)
        .join("\n")}`,
    );
  }
  const map = await buildRepoMap(absRoot).catch(() => "");
  if (map) parts.push(`PageRank repo map (key files & exported symbols):\n${map}`);
  const scopedRules = loadScopedRules(absRoot, tracked.slice(0, 120));
  if (scopedRules) parts.push(`Scoped workspace rules (.iris/rules/*.mdc):\n${scopedRules}`);
  const ideFlow = await readIdeFlowContext().catch(() => "");
  if (ideFlow) parts.push(`Active IDE flow:\n${ideFlow}`);
  return parts.join("\n\n");
}

const MAX_SESSION_CHATS = 40;
const MAX_SESSION_MESSAGES = 500;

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
