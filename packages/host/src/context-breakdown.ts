import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { claudeRulesExcerpt } from "./pool-context.js";
import { loadScopedRules } from "./pool-rules.js";
import { POOL_TOOLS } from "./pool-tools.js";
import { readRepoMemory } from "./repo-memory.js";
import { discoverSkills } from "./skill-loader.js";

export type ContextBreakdownRow = {
  category: string;
  chars: number;
  estTokens: number;
};

/** Estimate context-window usage by category for `/context` visibility (A-053). */
export function computeContextBreakdown(repoRoot: string): {
  totalChars: number;
  estTotalTokens: number;
  categories: ContextBreakdownRow[];
} {
  const absRoot = resolve(repoRoot);
  const agentsPath = join(absRoot, "AGENTS.md");
  const agentsChars = existsSync(agentsPath)
    ? Math.min(6000, readFileSync(agentsPath, "utf8").trim().length)
    : 0;
  const claudeChars = claudeRulesExcerpt(absRoot).length;
  const scopedChars = loadScopedRules(absRoot, []).length;
  const memChars = readRepoMemory(absRoot).length;
  const skillsChars = discoverSkills(absRoot)
    .map((s) => `- ${s.name}: ${s.description}`)
    .join("\n").length;
  const toolsChars = JSON.stringify(POOL_TOOLS).length;
  const row = (category: string, chars: number): ContextBreakdownRow => ({
    category,
    chars,
    estTokens: Math.ceil(chars / 4),
  });
  const categories = [
    row("tools_schema", toolsChars),
    row("agents_md", agentsChars),
    row("claude_rules", claudeChars),
    row("scoped_mdc", scopedChars),
    row("repo_memory", memChars),
    row("skills_index", skillsChars),
  ];
  const totalChars = categories.reduce((n, r) => n + r.chars, 0);
  return { totalChars, estTotalTokens: Math.ceil(totalChars / 4), categories };
}
