import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { jsonObject, readStateFile } from "./state-file.js";

/**
 * A persistent index of local repos for the news sweep. Each repo gets one record: its structure, what it is about, the
 * files an update would touch, and the comparable programs worth monitoring. A sweep rebuilds a record only when the
 * repo's HEAD moved or the record is older than REPO_RECORD_MAX_AGE_MS. Comparables are kept across rebuilds and are
 * only flagged as due for a fresh web lookup after COMPARABLES_MAX_AGE_MS. So a scan does not start from scratch.
 */

export const REPO_RECORD_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const COMPARABLES_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const ABOUT_MAX = 280;
const STRUCTURE_MAX = 60;
const SKIP_ENTRIES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "target",
  ".venv",
  "venv",
  "__pycache__",
]);
const UPDATE_FILES = new Set([
  "package.json",
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "pyproject.toml",
  "requirements.txt",
  "Cargo.toml",
  "Cargo.lock",
  "go.mod",
  "go.sum",
  "build.gradle",
  "build.gradle.kts",
  "settings.gradle.kts",
  "gradle.properties",
  "Gemfile",
  "Gemfile.lock",
]);

export type RepoInput = { name: string; path: string };

export type RepoRecord = {
  name: string;
  path: string;
  head: string | null;
  scannedAt: number;
  about: string;
  structure: string[];
  updateTargets: string[];
  comparables: string[];
  comparablesAt: number | null;
};

export type SweepIndex = { version: 1; repos: Record<string, RepoRecord> };

export type SweepResult = {
  records: RepoRecord[];
  rebuilt: string[];
  reused: string[];
  /** Repos whose comparables are missing or older than COMPARABLES_MAX_AGE_MS. The bot should refresh them. */
  comparablesDue: string[];
  missing: string[];
};

/** The commit sha at HEAD, read from the ref files directly. Null when the folder has no readable HEAD. */
export function readHeadSha(repoDir: string): string | null {
  const gitDir = join(repoDir, ".git");
  try {
    const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
    const ref = /^ref:\s*(.+)$/.exec(head);
    if (!ref) return /^[0-9a-f]{40}$/i.test(head) ? head : null;
    const refPath = ref[1]!.trim();
    try {
      const sha = readFileSync(join(gitDir, refPath), "utf8").trim();
      if (/^[0-9a-f]{40}$/i.test(sha)) return sha;
    } catch {
      // Not a loose ref. Fall through to packed-refs.
    }
    const packed = readFileSync(join(gitDir, "packed-refs"), "utf8");
    for (const line of packed.split(/\r?\n/)) {
      const m = /^([0-9a-f]{40}) (.+)$/i.exec(line.trim());
      if (m && m[2] === refPath) return m[1]!;
    }
    return null;
  } catch {
    return null;
  }
}

/** The first prose paragraph of a README: no headings, badges, or blank-line padding. Capped for the index. */
export function summarizeReadme(text: string): string {
  const lines = text.split(/\r?\n/);
  const para: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const isSkip = !line || line.startsWith("#") || line.includes("![") || line.startsWith("<");
    if (isSkip) {
      if (para.length) break;
      continue;
    }
    para.push(line);
  }
  const joined = para.join(" ");
  return joined.length > ABOUT_MAX ? `${joined.slice(0, ABOUT_MAX).trimEnd()}...` : joined;
}

/** Manifests, lockfiles and workflow files that a dependency or CI update would touch. Keeps entry order. */
export function updateTargetsFrom(entries: string[], workflowFiles: string[]): string[] {
  const manifests = entries.filter((e) => UPDATE_FILES.has(e));
  const workflows = workflowFiles.map((f) => `.github/workflows/${f}`);
  return [...manifests, ...workflows];
}

function readReadme(repoDir: string): string {
  for (const name of ["README.md", "README.MD", "readme.md", "README"]) {
    const p = join(repoDir, name);
    if (existsSync(p)) {
      try {
        return readFileSync(p, "utf8");
      } catch {
        return "";
      }
    }
  }
  return "";
}

function listTop(repoDir: string): string[] {
  try {
    return readdirSync(repoDir)
      .filter((e) => !SKIP_ENTRIES.has(e))
      .sort()
      .slice(0, STRUCTURE_MAX);
  } catch {
    return [];
  }
}

function listWorkflows(repoDir: string): string[] {
  const dir = join(repoDir, ".github", "workflows");
  try {
    return readdirSync(dir)
      .filter((f) => /\.ya?ml$/i.test(f))
      .sort();
  } catch {
    return [];
  }
}

function buildRecord(repo: RepoInput, now: number, prev?: RepoRecord): RepoRecord {
  const top = listTop(repo.path);
  return {
    name: repo.name,
    path: repo.path,
    head: readHeadSha(repo.path),
    scannedAt: now,
    about: summarizeReadme(readReadme(repo.path)),
    structure: top,
    updateTargets: updateTargetsFrom(top, listWorkflows(repo.path)),
    comparables: prev?.comparables ?? [],
    comparablesAt: prev?.comparablesAt ?? null,
  };
}

export function loadSweepIndex(file: string): SweepIndex {
  // Rule R-02: saveSweepIndex writes this index back with the repos it holds, so an unreadable index is kept aside.
  return readStateFile(file, { version: 1, repos: {} } as SweepIndex, (text) => {
    const data = jsonObject<Partial<SweepIndex>>(text);
    if (data.version !== 1 || !data.repos || typeof data.repos !== "object") {
      throw new Error("it is not a repo sweep index");
    }
    return { version: 1, repos: data.repos };
  });
}

export function saveSweepIndex(file: string, index: SweepIndex): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(index, null, 2));
}

/** Where the index lives: under IRIS_HOME, never inside a repo. */
export function sweepIndexPath(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "repo-sweep.json");
}

/**
 * Sweep the given repos. Reuses each cached record unless its HEAD moved or it is too old.
 * Pure filesystem work: no git process and no network.
 */
export async function sweepRepos(
  repos: RepoInput[],
  opts: { indexFile?: string; now?: number } = {},
): Promise<SweepResult> {
  const indexFile = opts.indexFile ?? sweepIndexPath();
  const now = opts.now ?? Date.now();
  const index = loadSweepIndex(indexFile);
  const result: SweepResult = {
    records: [],
    rebuilt: [],
    reused: [],
    comparablesDue: [],
    missing: [],
  };

  for (const repo of repos) {
    let isDir = false;
    try {
      isDir = statSync(repo.path).isDirectory();
    } catch {
      isDir = false;
    }
    if (!isDir) {
      result.missing.push(repo.name);
      continue;
    }
    const prev = index.repos[repo.name];
    const head = readHeadSha(repo.path);
    const fresh =
      prev !== undefined &&
      prev.path === repo.path &&
      prev.head === head &&
      now - prev.scannedAt < REPO_RECORD_MAX_AGE_MS;

    const rec = fresh ? prev! : buildRecord(repo, now, prev);
    if (fresh) result.reused.push(repo.name);
    else result.rebuilt.push(repo.name);
    index.repos[repo.name] = rec;
    result.records.push(rec);

    const due = rec.comparablesAt === null || now - rec.comparablesAt >= COMPARABLES_MAX_AGE_MS;
    if (due) result.comparablesDue.push(repo.name);
  }

  saveSweepIndex(indexFile, index);
  return result;
}

/** The chat reply for a sweep: one line per repo, then what was rebuilt, reused, and still needs comparables. */
export function formatSweepReply(res: SweepResult): string {
  const lines = [
    `**Repo sweep:** ${res.records.length} repo(s) indexed, ${res.rebuilt.length} rebuilt, ${res.reused.length} reused.`,
  ];
  for (const r of res.records) {
    const tag = res.rebuilt.includes(r.name) ? "rebuilt" : "cached";
    lines.push(`- **${r.name}** (${tag}, HEAD ${r.head ? r.head.slice(0, 7) : "unknown"})`);
    lines.push(`  ${r.about || "No README summary."}`);
    if (r.updateTargets.length) lines.push(`  Update targets: ${r.updateTargets.join(", ")}`);
  }
  if (res.comparablesDue.length) {
    lines.push(`Comparables due for a web refresh: ${res.comparablesDue.join(", ")}.`);
  }
  if (res.missing.length) lines.push(`Missing on disk: ${res.missing.join(", ")}.`);
  return lines.join("\n");
}
