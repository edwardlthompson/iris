import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface DiscoveredSkill {
  name: string;
  description: string;
  path: string;
}

function parseFrontmatter(raw: string): { name?: string; description?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (!m) return {};
  const name = /^name:\s*(.+)$/m
    .exec(m[1] || "")?.[1]
    ?.trim()
    .replace(/^["']|["']$/g, "");
  const description = /^description:\s*(.+)$/m
    .exec(m[1] || "")?.[1]
    ?.trim()
    .replace(/^["']|["']$/g, "");
  return { name, description };
}

/** Discover SKILL.md packages across ~/.iris/skills, <repo>/.agents/skills, and .cursor/skills. */
export function discoverSkills(repoRoot: string, irisHome?: string): DiscoveredSkill[] {
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const absRepo = resolve(repoRoot);
  const dirs = [
    join(home, "skills"),
    join(absRepo, ".agents", "skills"),
    join(absRepo, ".cursor", "skills"),
  ];
  const seen = new Map<string, DiscoveredSkill>();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const skillFile = join(dir, ent.name, "SKILL.md");
      if (!existsSync(skillFile)) continue;
      try {
        const raw = readFileSync(skillFile, "utf8");
        const fm = parseFrontmatter(raw);
        const name = fm.name || ent.name;
        if (!seen.has(name)) {
          seen.set(name, {
            name,
            description: (fm.description || "Custom skill").slice(0, 140),
            path: skillFile,
          });
        }
      } catch {
        /* ignore unreadable skill */
      }
    }
  }
  return [...seen.values()];
}

export function loadSkillContent(name: string, repoRoot: string, irisHome?: string): string {
  const skills = discoverSkills(repoRoot, irisHome);
  const hit = skills.find(
    (s) =>
      s.name.toLowerCase() ===
      String(name || "")
        .trim()
        .toLowerCase(),
  );
  if (!hit)
    return `Skill not found: ${name}. Available: ${skills.map((s) => s.name).join(", ") || "none"}`;
  return readFileSync(hit.path, "utf8").slice(0, 8000);
}
