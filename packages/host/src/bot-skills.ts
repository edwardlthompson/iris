import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type BotSkill = { slug: string; name: string; content: string; updatedAt: number };

function skillsDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "skills");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function safeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Lists portable markdown skill files stored under ~/.iris/skills/. */
export function listBotSkills(): Array<{ slug: string; name: string; preview: string }> {
  const dir = skillsDir();
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const slug = f.slice(0, -3);
      const content = readFileSync(join(dir, f), "utf8");
      const firstHeading = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || slug;
      return { slug, name: firstHeading, preview: content.slice(0, 140) };
    });
}

export function readBotSkill(slug: string): BotSkill | null {
  const s = safeSlug(slug);
  if (!s) return null;
  const file = join(skillsDir(), `${s}.md`);
  if (!existsSync(file)) return null;
  const content = readFileSync(file, "utf8");
  const name = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || s;
  return { slug: s, name, content, updatedAt: Date.now() };
}

export function saveBotSkill(slugOrName: string, content: string): BotSkill {
  const s = safeSlug(slugOrName);
  if (!s) throw new Error("Valid skill slug or name required.");
  const file = join(skillsDir(), `${s}.md`);
  const text = content.trim();
  if (!text) throw new Error("Skill content cannot be empty.");
  writeFileSync(file, `${text}\n`, "utf8");
  const name = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() || s;
  return { slug: s, name, content: text, updatedAt: Date.now() };
}

export function deleteBotSkill(slug: string): boolean {
  const s = safeSlug(slug);
  if (!s) return false;
  const file = join(skillsDir(), `${s}.md`);
  if (!existsSync(file)) return false;
  rmSync(file, { force: true });
  return true;
}
