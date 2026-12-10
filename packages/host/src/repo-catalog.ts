import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { lockedRepo, type RepoLock } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type RepoRow = {
  name: string;
  path: string | null;
  branch: string | null;
  cloned: boolean;
};

/** The catalog changes when repos are cloned, not on every tap. Five minutes is plenty. */
export const REPO_CATALOG_TTL_MS = 5 * 60 * 1000;
export const REPO_CATALOG_MAX_ROWS = 40;

/** Branch name from a `.git/HEAD` file body, or null for a detached HEAD. Pure. */
export function branchFromHead(head: string): string | null {
  const m = /^ref:\s*refs\/heads\/(.+)$/m.exec(head.trim());
  return m ? m[1]!.trim() : null;
}

/** Read the branch straight from `.git/HEAD`: no process spawn per repo. */
function readBranch(repoDir: string): string | null {
  try {
    return branchFromHead(readFileSync(join(repoDir, ".git", "HEAD"), "utf8"));
  } catch {
    return null;
  }
}

async function gitRoot(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 3000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/** Parent folders that usually hold checkouts. Only their direct children are checked. */
function scanParents(lock: RepoLock): string[] {
  return [
    join(lock.path, ".."),
    join(homedir(), "Argus Runner"),
    join(homedir(), "source"),
    join(homedir(), "repos"),
    join(homedir(), "projects"),
    join(homedir(), "dev"),
    join(homedir(), "code"),
  ];
}

/**
 * Local checkouts. The old version scanned the whole home folder and ran two git processes per
 * repo, synchronously, which blocked the host for about 10 seconds on every "repos" request.
 */
async function localRoots(lock: RepoLock): Promise<RepoRow[]> {
  const rows: RepoRow[] = [];
  const seen = new Set<string>();
  const add = (dir: string, branch: string | null) => {
    const key = dir.replace(/\\/g, "/").toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ name: basename(dir), path: dir, branch, cloned: true });
  };
  const root = await gitRoot(lock.path);
  if (root) add(root, readBranch(root));
  for (const parent of scanParents(lock)) {
    if (!existsSync(parent)) continue;
    let names: string[] = [];
    try {
      names = readdirSync(parent);
    } catch {
      continue;
    }
    for (const name of names) {
      if (rows.length >= REPO_CATALOG_MAX_ROWS) return rows;
      const dir = join(parent, name);
      try {
        if (!statSync(dir).isDirectory() || !existsSync(join(dir, ".git"))) continue;
      } catch {
        continue;
      }
      add(dir, readBranch(dir));
    }
  }
  return rows;
}

async function ghNames(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(
      "gh",
      ["repo", "list", "--limit", "30", "--json", "name"],
      { encoding: "utf8", windowsHide: true, timeout: 8000 },
    );
    const rows = JSON.parse(stdout) as { name?: string }[];
    return rows.map((r) => r.name || "").filter(Boolean);
  } catch {
    return [];
  }
}

type Cached = { key: string; at: number; rows: RepoRow[] };
let cache: Cached | null = null;
let inFlight: { key: string; promise: Promise<RepoRow[]> } | null = null;

async function buildCatalog(lock: RepoLock): Promise<RepoRow[]> {
  const [local, names] = await Promise.all([localRoots(lock), ghNames()]);
  const have = new Set(local.map((r) => r.name.toLowerCase()));
  const remote = names
    .filter((name) => !have.has(name.toLowerCase()))
    .map((name) => ({ name, path: null, branch: null, cloned: false }));
  return [...local, ...remote];
}

/** The local checkouts only, found on disk. No GitHub lookup, so it returns at once. */
export function listLocalRepoRows(lock: RepoLock = lockedRepo()): Promise<RepoRow[]> {
  return localRoots(lock);
}

/** Local checkouts first, then GitHub names from the PC's existing gh login. Cached per repo lock. */
export async function listRepoCatalog(lock: RepoLock = lockedRepo()): Promise<RepoRow[]> {
  const key = lock.path;
  if (cache && cache.key === key && Date.now() - cache.at < REPO_CATALOG_TTL_MS) return cache.rows;
  if (inFlight && inFlight.key === key) return inFlight.promise;
  const promise = buildCatalog(lock).then((rows) => {
    cache = { key, at: Date.now(), rows };
    return rows;
  });
  inFlight = { key, promise };
  promise
    .finally(() => {
      if (inFlight?.promise === promise) inFlight = null;
    })
    .catch(() => {});
  return promise;
}

/** Drop the cache, e.g. after a clone or a repo lock change. */
export function invalidateRepoCatalog(): void {
  cache = null;
}
