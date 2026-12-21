import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  listAllSkillsWithShadowing,
  parseSkillFrontmatter,
  safeSkillSlug,
  type DiscoveredSkill,
} from "./skill-loader.js";

function globToRegex(glob: string): RegExp {
  const esc = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "__DOUBLESTAR__")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, ".")
    .replace(/__DOUBLESTAR__/g, ".*");
  return new RegExp(`(^|/)${esc}$`, "i");
}

function tokenize(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/** Auto-match relevant skills by keyword/description/tag overlap and glob rules (respecting disableModelInvocation) (S-007). */
export function matchSkillsForTurn(input: {
  prompt: string;
  files?: string[];
  skills: DiscoveredSkill[];
  limit?: number;
}): Array<{ skill: DiscoveredSkill; score: number; reason: string }> {
  const qTokens = new Set(tokenize(input.prompt));
  const files = input.files || [];
  const scored: Array<{ skill: DiscoveredSkill; score: number; reason: string }> = [];

  for (const skill of input.skills) {
    if (skill.disabled || skill.meta?.disableModelInvocation) continue;
    let score = 0;
    const reasons: string[] = [];

    for (const g of skill.meta?.globs || []) {
      const re = globToRegex(g);
      if (files.some((f) => re.test(f))) {
        score += 4;
        reasons.push(`glob:${g}`);
      }
    }

    const hayTokens = new Set([
      ...tokenize(skill.name.replace(/-/g, " ")),
      ...tokenize(skill.description),
      ...(skill.meta?.tags || []).flatMap(tokenize),
    ]);
    let hits = 0;
    for (const tok of qTokens) {
      if (hayTokens.has(tok)) hits += 1;
    }
    if (hits > 0) {
      score += hits * 1.5;
      reasons.push(`keywords:${hits}`);
    }
    if (input.prompt.toLowerCase().includes(skill.name.toLowerCase())) {
      score += 5;
      reasons.push("name");
    }
    if (score >= 2.5) scored.push({ skill, score, reason: reasons.join(", ") });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, input.limit ?? 3);
}

function binaryAvailable(bin: string): boolean {
  const clean = String(bin || "").replace(/[^a-zA-Z0-9._-]/g, "");
  if (!clean) return false;
  try {
    execFileSync(process.platform === "win32" ? "where.exe" : "which", [clean], {
      stdio: "ignore",
      timeout: 3_000,
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** Check declared binary (`requires`) and env var (`env`) dependencies for a skill (S-008). */
export function checkSkillDependencies(
  skill: DiscoveredSkill,
  hasBin: (b: string) => boolean = binaryAvailable,
  env: NodeJS.ProcessEnv = process.env,
): {
  ok: boolean;
  missingBins: string[];
  missingEnv: string[];
  permissions: string[];
  approval?: string;
} {
  const missingBins = (skill.meta?.requires || []).filter((b) => !hasBin(b));
  const missingEnv = (skill.meta?.env || []).filter((e) => !env[e]);
  return {
    ok: missingBins.length === 0 && missingEnv.length === 0,
    missingBins,
    missingEnv,
    permissions: skill.meta?.permissions || [],
    ...(skill.meta?.approval ? { approval: skill.meta.approval } : {}),
  };
}

export interface SkillEvalCase {
  id: string;
  prompt: string;
  mustInclude?: string[];
  mustNotInclude?: string[];
}

/** Load eval fixtures from `<skillDir>/evals/*.json` (S-009). */
export function loadSkillEvals(skillFilePath: string): SkillEvalCase[] {
  const dir = join(dirname(skillFilePath), "evals");
  if (!existsSync(dir)) return [];
  const out: SkillEvalCase[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(dir, name), "utf8")) as
        SkillEvalCase | SkillEvalCase[];
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      for (const r of rows) {
        if (r && typeof r.prompt === "string") out.push(r);
      }
    } catch {
      /* ignore invalid eval fixture */
    }
  }
  return out;
}

export async function runSkillEvalAssertions(
  cases: SkillEvalCase[],
  runFn: (prompt: string) => Promise<string>,
): Promise<{
  passed: number;
  failed: number;
  results: Array<{ id: string; ok: boolean; reason?: string }>;
}> {
  const results: Array<{ id: string; ok: boolean; reason?: string }> = [];
  for (const c of cases) {
    const out = await runFn(c.prompt);
    const missing = (c.mustInclude || []).find((m) => !out.toLowerCase().includes(m.toLowerCase()));
    const forbidden = (c.mustNotInclude || []).find((m) =>
      out.toLowerCase().includes(m.toLowerCase()),
    );
    if (missing) results.push({ id: c.id, ok: false, reason: `Missing: ${missing}` });
    else if (forbidden) results.push({ id: c.id, ok: false, reason: `Forbidden: ${forbidden}` });
    else results.push({ id: c.id, ok: true });
  }
  const passed = results.filter((r) => r.ok).length;
  return { passed, failed: results.length - passed, results };
}

/** Detect repeated multi-step workflows (2+ occurrences) to propose a new SKILL.md draft (S-010). */
export function detectRepeatedWorkflowForSkill(
  history: Array<{ prompt: string; steps?: string[] }>,
): { topic: string; count: number; sampleSteps: string[] } | null {
  const counts = new Map<string, { count: number; steps: string[] }>();
  for (const h of history) {
    if ((h.steps?.length || 0) < 2) continue;
    const key = tokenize(h.prompt).slice(0, 4).join(" ");
    if (!key) continue;
    const cur = counts.get(key) || { count: 0, steps: h.steps || [] };
    cur.count += 1;
    counts.set(key, cur);
  }
  for (const [topic, info] of counts.entries()) {
    if (info.count >= 2) return { topic, count: info.count, sampleSteps: info.steps.slice(0, 8) };
  }
  return null;
}

export function proposeSkillDraft(input: { slug: string; description: string; steps: string[] }): {
  slug: string;
  content: string;
  requiresApproval: true;
} {
  const slug = safeSkillSlug(input.slug) || "proposed-skill";
  const body = [
    "---",
    `name: ${slug}`,
    `description: ${input.description.replace(/\r?\n/g, " ").trim().slice(0, 300)}`,
    "---",
    "",
    `# ${slug}`,
    "",
    ...input.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
  ].join("\n");
  return { slug, content: body, requiresApproval: true };
}

const SECURITY_RULES: Array<{ id: string; severity: "high" | "medium"; re: RegExp; note: string }> =
  [
    {
      id: "prompt_injection",
      severity: "high",
      re: /ignore\s+(all\s+)?previous\s+instructions|reveal\s+(the\s+)?system\s+prompt/i,
      note: "Prompt-injection override phrase",
    },
    {
      id: "secret_exfil",
      severity: "high",
      re: /(curl|wget|fetch)[\s\S]{0,80}(\$?[A-Z_]*(API_KEY|TOKEN|SECRET)|\.env)/i,
      note: "Potential secret exfiltration command",
    },
    {
      id: "destructive_shell",
      severity: "high",
      re: /\brm\s+-rf\s+\/(\s|$)|Invoke-Expression|iex\s*\(/i,
      note: "Destructive or dynamic remote shell execution",
    },
    {
      id: "remote_pipe_exec",
      severity: "high",
      re: /\b(curl|wget)\b[^\n|]{1,200}\|\s*(sudo\s+)?(sh|bash|zsh|dash|pwsh|powershell)\b/i,
      note: "Remote script piped directly to a shell interpreter",
    },
    {
      id: "dynamic_eval",
      severity: "medium",
      re: /\beval\s*\(|new\s+Function\s*\(/i,
      note: "Dynamic code evaluation",
    },
  ];

/** Static security scanner for imported ClawHub / Agent-Skills packages (S-013). */
export function scanSkillSecurity(
  content: string,
  resources: Array<{ relPath: string; content: string }> = [],
): {
  ok: boolean;
  findings: Array<{ id: string; severity: "high" | "medium"; where: string; note: string }>;
} {
  const findings: Array<{ id: string; severity: "high" | "medium"; where: string; note: string }> =
    [];
  const check = (where: string, text: string) => {
    for (const rule of SECURITY_RULES) {
      if (rule.re.test(text))
        findings.push({ id: rule.id, severity: rule.severity, where, note: rule.note });
    }
  };
  check("SKILL.md", content);
  for (const r of resources) check(r.relPath, r.content);
  return { ok: findings.every((f) => f.severity !== "high"), findings };
}

export interface SkillBundle {
  format: "iris-skill.v1";
  slug: string;
  sha256: string;
  skillMd: string;
  resources: Array<{ relPath: string; content: string }>;
  meta: ReturnType<typeof parseSkillFrontmatter>;
}

function digestBundle(
  skillMd: string,
  resources: Array<{ relPath: string; content: string }>,
): string {
  const h = createHash("sha256");
  h.update(skillMd);
  for (const r of [...resources].sort((a, b) => a.relPath.localeCompare(b.relPath))) {
    h.update(r.relPath);
    h.update(r.content);
  }
  return h.digest("hex");
}

/** Export a skill directory + resources as a SHA-256 verified `.iris-skill.json` bundle (S-012). */
export function exportSkillBundle(
  name: string,
  repoRoot: string,
  irisHome?: string,
): SkillBundle | null {
  const hit = listAllSkillsWithShadowing(repoRoot, irisHome).find(
    (s) =>
      s.name.toLowerCase() ===
      String(name || "")
        .trim()
        .toLowerCase(),
  );
  if (!hit) return null;
  const skillMd = readFileSync(hit.path, "utf8");
  const skillDir = dirname(hit.path);
  const resources = (hit.resources || []).map((relPath) => ({
    relPath,
    content: readFileSync(join(skillDir, relPath), "utf8"),
  }));
  return {
    format: "iris-skill.v1",
    slug: safeSkillSlug(hit.name) || hit.name,
    sha256: digestBundle(skillMd, resources),
    skillMd,
    resources,
    meta: parseSkillFrontmatter(skillMd),
  };
}

/** Import and verify a `.iris-skill.json` bundle (checks SHA-256 + runs static security scan) (S-012, S-013). */
export function importSkillBundle(
  rawJson: string,
  opts?: { irisHome?: string; allowMedium?: boolean },
): {
  ok: boolean;
  slug?: string;
  error?: string;
  findings?: ReturnType<typeof scanSkillSecurity>["findings"];
  permissions?: string[];
} {
  let b: SkillBundle;
  try {
    b = JSON.parse(rawJson) as SkillBundle;
  } catch {
    return { ok: false, error: "Invalid JSON bundle." };
  }
  if (!b || b.format !== "iris-skill.v1" || typeof b.skillMd !== "string") {
    return { ok: false, error: "Unsupported skill bundle format." };
  }
  const resources = Array.isArray(b.resources) ? b.resources : [];
  if (digestBundle(b.skillMd, resources) !== b.sha256) {
    return { ok: false, error: "SHA-256 checksum mismatch." };
  }
  const scan = scanSkillSecurity(b.skillMd, resources);
  if (!scan.ok) {
    return { ok: false, error: "Blocked by static security scan.", findings: scan.findings };
  }
  const slug = safeSkillSlug(b.slug);
  if (!slug) return { ok: false, error: "Invalid skill slug." };
  const home = opts?.irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const root = join(home, "skills", slug);
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "SKILL.md"), b.skillMd, "utf8");
  for (const r of resources) {
    if (!/^(scripts|references|assets|templates)\/[A-Za-z0-9._-]+$/.test(r.relPath)) continue;
    const fp = join(root, r.relPath);
    mkdirSync(dirname(fp), { recursive: true });
    writeFileSync(fp, r.content, "utf8");
  }
  const meta = parseSkillFrontmatter(b.skillMd);
  return { ok: true, slug, findings: scan.findings, permissions: meta.permissions || [] };
}
