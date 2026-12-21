import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export type SkillSourceKind = "global" | "agents" | "cursor" | "claude";

export interface SkillFrontmatter {
  name?: string | undefined;
  description?: string | undefined;
  tags?: string[] | undefined;
  globs?: string[] | undefined;
  tools?: string[] | undefined;
  env?: string[] | undefined;
  requires?: string[] | undefined;
  permissions?: string[] | undefined;
  domains?: string[] | undefined;
  mcpServers?: string[] | undefined;
  disableModelInvocation?: boolean | undefined;
  model?: string | undefined;
  version?: string | undefined;
  author?: string | undefined;
  approval?: string | undefined;
  hooks?: string[] | undefined;
}

export interface DiscoveredSkill {
  name: string;
  description: string;
  path: string;
  source?: SkillSourceKind | undefined;
  disabled?: boolean | undefined;
  shadows?: string[] | undefined;
  meta?: SkillFrontmatter | undefined;
  resources?: string[] | undefined;
}

const RESOURCE_DIRS = ["scripts", "references", "assets", "templates"] as const;

function stripQuotes(s: string): string {
  return s.trim().replace(/^["']|["']$/g, "");
}

function parseListValue(raw: string): string[] {
  const s = raw.trim();
  if (s.startsWith("[") && s.endsWith("]")) {
    return s
      .slice(1, -1)
      .split(",")
      .map((x) => stripQuotes(x))
      .filter(Boolean);
  }
  return s
    .split(",")
    .map((x) => stripQuotes(x))
    .filter(Boolean);
}

/** Full YAML frontmatter parser supporting multiline blocks, lists, globs, deps, and invocation flags (S-005). */
export function parseSkillFrontmatter(raw: string): SkillFrontmatter {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (!m) return {};
  const lines = (m[1] || "").split(/\r?\n/);
  const out: SkillFrontmatter = {};
  const assignList = (k: string, vals: string[]) => {
    const clean = vals.map(stripQuotes).filter(Boolean);
    if (!clean.length) return;
    if (k === "tags") out.tags = clean;
    else if (k === "globs") out.globs = clean;
    else if (k === "tools") out.tools = clean;
    else if (k === "env") out.env = clean;
    else if (k === "requires") out.requires = clean;
    else if (k === "permissions") out.permissions = clean;
    else if (k === "domains") out.domains = clean;
    else if (k === "mcpservers" || k === "mcp-servers") out.mcpServers = clean;
    else if (k === "hooks") out.hooks = clean;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const ln = lines[i] || "";
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(ln);
    if (!kv) continue;
    const key = kv[1]!.toLowerCase();
    const val = (kv[2] || "").trim();

    if (val === "|" || val === ">" || val === "|-" || val === ">-") {
      const block: string[] = [];
      while (i + 1 < lines.length && /^[ \t]+/.test(lines[i + 1] || "")) {
        i += 1;
        block.push((lines[i] || "").trim());
      }
      if (key === "description") out.description = block.join(val.startsWith(">") ? " " : "\n");
      continue;
    }

    if (!val && i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1] || "")) {
      const items: string[] = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1] || "")) {
        i += 1;
        items.push((lines[i] || "").replace(/^\s*-\s+/, ""));
      }
      assignList(key, items);
      continue;
    }

    if (key === "name") out.name = stripQuotes(val);
    else if (key === "description") out.description = stripQuotes(val);
    else if (key === "model") out.model = stripQuotes(val);
    else if (key === "version") out.version = stripQuotes(val);
    else if (key === "author") out.author = stripQuotes(val);
    else if (key === "approval") out.approval = stripQuotes(val);
    else if (key === "disable-model-invocation" || key === "disablemodelinvocation") {
      out.disableModelInvocation = /^(true|yes|1)$/i.test(val);
    } else {
      assignList(key, parseListValue(val));
    }
  }
  return out;
}

function disabledSkillsFile(irisHome?: string): string {
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(home, { recursive: true });
  return join(home, "skills-disabled.json");
}

export function readDisabledSkills(irisHome?: string): Set<string> {
  const fp = disabledSkillsFile(irisHome);
  if (!existsSync(fp)) return new Set();
  try {
    const arr = JSON.parse(readFileSync(fp, "utf8")) as unknown;
    return new Set(Array.isArray(arr) ? arr.map((x) => String(x).toLowerCase()) : []);
  } catch {
    return new Set();
  }
}

export function setSkillDisabled(name: string, disabled: boolean, irisHome?: string): string[] {
  const set = readDisabledSkills(irisHome);
  const key = String(name || "")
    .trim()
    .toLowerCase();
  if (disabled) set.add(key);
  else set.delete(key);
  const list = [...set].sort();
  writeFileSync(disabledSkillsFile(irisHome), JSON.stringify(list, null, 2), "utf8");
  return list;
}

function listDirResources(skillDir: string): string[] {
  const out: string[] = [];
  for (const sub of RESOURCE_DIRS) {
    const subDir = join(skillDir, sub);
    if (!existsSync(subDir)) continue;
    try {
      for (const ent of readdirSync(subDir, { withFileTypes: true })) {
        if (ent.isFile()) out.push(`${sub}/${ent.name}`);
      }
    } catch {
      /* ignore unreadable resource dir */
    }
  }
  return out.sort();
}

/** List all SKILL.md packages including shadowed duplicates and source precedence (S-011). */
export function listAllSkillsWithShadowing(repoRoot: string, irisHome?: string): DiscoveredSkill[] {
  const home = irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const absRepo = resolve(repoRoot);
  const disabled = readDisabledSkills(irisHome);
  const sources: Array<{ kind: SkillSourceKind; dir: string }> = [
    { kind: "global", dir: join(home, "skills") },
    { kind: "agents", dir: join(absRepo, ".agents", "skills") },
    { kind: "cursor", dir: join(absRepo, ".cursor", "skills") },
    { kind: "claude", dir: join(absRepo, ".claude", "skills") },
  ];
  const seen = new Map<string, DiscoveredSkill>();
  for (const { kind, dir } of sources) {
    if (!existsSync(dir)) continue;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const skillDir = join(dir, ent.name);
      const skillFile = join(skillDir, "SKILL.md");
      if (!existsSync(skillFile)) continue;
      try {
        const raw = readFileSync(skillFile, "utf8");
        const meta = parseSkillFrontmatter(raw);
        const name = meta.name || ent.name;
        const key = name.toLowerCase();
        const existing = seen.get(key);
        if (existing) {
          existing.shadows = [...(existing.shadows || []), `${kind}:${skillFile}`];
          continue;
        }
        seen.set(key, {
          name,
          description: (meta.description || "Custom skill").slice(0, 500),
          path: skillFile,
          source: kind,
          disabled: disabled.has(key),
          meta,
          resources: listDirResources(skillDir),
        });
      } catch {
        /* ignore unreadable skill */
      }
    }
  }
  return [...seen.values()];
}

/** Discover enabled SKILL.md packages across ~/.iris/skills, <repo>/.agents/skills, .cursor/skills and .claude/skills (A-071, S-005, S-011). */
export function discoverSkills(repoRoot: string, irisHome?: string): DiscoveredSkill[] {
  return listAllSkillsWithShadowing(repoRoot, irisHome).filter((s) => !s.disabled);
}

export function loadSkillContent(name: string, repoRoot: string, irisHome?: string): string {
  const skills = listAllSkillsWithShadowing(repoRoot, irisHome);
  const hit = skills.find(
    (s) =>
      s.name.toLowerCase() ===
      String(name || "")
        .trim()
        .toLowerCase(),
  );
  if (!hit)
    return `Skill not found: ${name}. Available: ${skills.map((s) => s.name).join(", ") || "none"}`;
  return readFileSync(hit.path, "utf8").slice(0, 12_000);
}

/** List bundled progressive-disclosure files under scripts/, references/, assets/, templates/ (S-004). */
export function listSkillResources(name: string, repoRoot: string, irisHome?: string): string[] {
  const hit = listAllSkillsWithShadowing(repoRoot, irisHome).find(
    (s) =>
      s.name.toLowerCase() ===
      String(name || "")
        .trim()
        .toLowerCase(),
  );
  return hit?.resources ?? [];
}

/** Read a bundled resource file inside a skill package safely (blocks path traversal) (S-004). */
export function readSkillResource(
  name: string,
  relPath: string,
  repoRoot: string,
  irisHome?: string,
): { ok: true; relPath: string; content: string } | { ok: false; error: string } {
  const hit = listAllSkillsWithShadowing(repoRoot, irisHome).find(
    (s) =>
      s.name.toLowerCase() ===
      String(name || "")
        .trim()
        .toLowerCase(),
  );
  if (!hit) return { ok: false, error: `Skill not found: ${name}` };
  const skillDir = resolve(hit.path, "..");
  const full = resolve(skillDir, relPath);
  const sep = process.platform === "win32" ? "\\" : "/";
  if (!full.startsWith(`${skillDir}${sep}`) || !existsSync(full) || !statSync(full).isFile()) {
    return { ok: false, error: "Rejected: resource path outside skill package or missing." };
  }
  return { ok: true, relPath, content: readFileSync(full, "utf8").slice(0, 16_000) };
}

export function safeSkillSlug(raw: string): string {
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
  const desc = (description || "Custom skill").replace(/\r?\n/g, " ").trim().slice(0, 500);
  const content = text.startsWith("---")
    ? `${text}\n`
    : `---\nname: ${slug}\ndescription: ${desc}\n---\n\n${text}\n`;
  writeFileSync(file, content, "utf8");
  return {
    name: slug,
    description: desc,
    path: file,
    source: "global",
    meta: parseSkillFrontmatter(content),
  };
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
      blocks.push(`<skill name="${name}">\n${content.slice(0, 3500).trim()}\n</skill>`);
    }
  }
  return blocks.length ? `Active Skills:\n${blocks.join("\n\n")}` : "";
}
