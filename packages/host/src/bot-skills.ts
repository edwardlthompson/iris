import {
  deleteSkillPackage,
  discoverSkills,
  loadSkillContent,
  safeSkillSlug,
  saveSkillPackage,
} from "./skill-loader.js";

export type BotSkill = { slug: string; name: string; content: string; updatedAt: number };

/** Unified wrapper over skill-loader.ts (<slug>/SKILL.md single source of truth — S-001). */
export function listBotSkills(): Array<{ slug: string; name: string; preview: string }> {
  return discoverSkills(process.cwd()).map((s) => ({
    slug: s.name,
    name: s.name,
    preview: s.description.slice(0, 140),
  }));
}

export function readBotSkill(slug: string): BotSkill | null {
  const s = safeSkillSlug(slug);
  if (!s) return null;
  const content = loadSkillContent(s, process.cwd());
  if (content.startsWith("Skill not found:")) return null;
  const name = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || s;
  return { slug: s, name, content, updatedAt: Date.now() };
}

export function saveBotSkill(slugOrName: string, content: string): BotSkill {
  const s = safeSkillSlug(slugOrName);
  if (!s) throw new Error("Valid skill slug or name required.");
  const text = content.trim();
  if (!text) throw new Error("Skill content cannot be empty.");
  const firstDesc =
    /^description:\s*(.+)$/m.exec(text)?.[1]?.trim() ||
    /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ||
    "Custom skill";
  saveSkillPackage(s, firstDesc, text);
  return { slug: s, name: s, content: text, updatedAt: Date.now() };
}

export function deleteBotSkill(slug: string): boolean {
  return deleteSkillPackage(slug);
}
