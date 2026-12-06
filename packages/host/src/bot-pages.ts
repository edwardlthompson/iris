import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type BotPage = { slug: string; title: string; content: string; updatedAt: number };

function pagesDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-pages");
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

/** Lists editable bot pages stored under ~/.iris/bot-pages/. */
export function listBotPages(): Array<{ slug: string; title: string }> {
  const dir = pagesDir();
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const slug = f.slice(0, -3);
      const content = readFileSync(join(dir, f), "utf8");
      const title = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || slug;
      return { slug, title };
    });
}

export function readBotPage(slug: string): BotPage | null {
  const s = safeSlug(slug);
  if (!s) return null;
  const file = join(pagesDir(), `${s}.md`);
  if (!existsSync(file)) return null;
  const content = readFileSync(file, "utf8");
  const title = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || s;
  return { slug: s, title, content, updatedAt: Date.now() };
}

export function writeBotPage(slug: string, content: string): BotPage {
  const s = safeSlug(slug);
  if (!s) throw new Error("Valid page slug required.");
  const file = join(pagesDir(), `${s}.md`);
  writeFileSync(file, content, "utf8");
  const title = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || s;
  return { slug: s, title, content, updatedAt: Date.now() };
}

/** Replaces a target substring in place on an editable bot page. */
export function patchBotPage(slug: string, target: string, replacement: string): BotPage {
  const existing = readBotPage(slug);
  if (!existing) throw new Error(`Page "${slug}" not found.`);
  if (!existing.content.includes(target)) throw new Error("Target section not found in page.");
  return writeBotPage(slug, existing.content.replace(target, replacement));
}
