import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface DiscoveredSkill {
  name: string;
  description: string;
  path: string;
}

function parseFrontmatter(raw: string): {
  name?: string | undefined;
  description?: string | undefined;
} {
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

/** Discover SKILL.md packages across ~/.iris/skills, <repo>/.agents/skills, .cursor/skills and .claude/skills (A-071). */
export function discoverSkills(repoRoot: string, irisHome?: string): DiscoveredSkill[] {
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const absRepo = resolve(repoRoot);
  const dirs = [
    join(home, "skills"),
    join(absRepo, ".agents", "skills"),
    join(absRepo, ".cursor", "skills"),
    join(absRepo, ".claude", "skills"),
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

function safeSkillSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Creates or updates a portable SKILL.md directory under ~/.iris/skills/<slug>/SKILL.md. */
export function saveSkillPackage(
  name: string,
  description: string,
  body: string,
  irisHome?: string,
): DiscoveredSkill {
  const slug = safeSkillSlug(name);
  if (!slug) throw new Error("Valid skill name is required.");
  const text = body.trim();
  if (!text) throw new Error("Skill instructions cannot be empty.");
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const dir = join(home, "skills", slug);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "SKILL.md");
  const desc = (description || "Custom skill").replace(/\r?\n/g, " ").trim().slice(0, 140);
  writeFileSync(file, `---\nname: ${slug}\ndescription: ${desc}\n---\n\n${text}\n`, "utf8");
  return { name: slug, description: desc, path: file };
}

/** Deletes a user skill directory under ~/.iris/skills/<slug>. */
export function deleteSkillPackage(name: string, irisHome?: string): boolean {
  const slug = safeSkillSlug(name);
  if (!slug) return false;
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const dir = join(home, "skills", slug);
  if (!existsSync(dir)) return false;
  rmSync(dir, { recursive: true, force: true });
  return true;
}

/** Formats selected skill names into a compact instruction block for bot or coding prompts. */
export function formatSkillsPrompt(
  names: readonly string[] | undefined,
  repoRoot: string,
  irisHome?: string,
): string {
  if (!names?.length) return "";
  const blocks: string[] = [];
  for (const name of names) {
    const content = loadSkillContent(name, repoRoot, irisHome);
    if (!content.startsWith("Skill not found:")) {
      blocks.push(`<skill name="${name}">\n${content.slice(0, 2500).trim()}\n</skill>`);
    }
  }
  return blocks.length ? `Active Skills:\n${blocks.join("\n\n")}` : "";
}
