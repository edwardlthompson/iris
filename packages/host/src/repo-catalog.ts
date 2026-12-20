import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { promisify } from "node:util";
import { lockedRepo, recentRepoPaths, setLockedRepo, type RepoLock } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type RepoRow = {
  name: string;
  path: string | null;
  branch: string | null;
  cloned: boolean;
  /** owner/name on GitHub, for a repo that is not cloned here. */
  slug?: string;
};

/** The catalog changes when repos are cloned, not on every tap. Five minutes is plenty. */
export const REPO_CATALOG_TTL_MS = 5 * 60 * 1000;
export const REPO_CATALOG_MAX_ROWS = 120;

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

export async function gitRoot(cwd: string): Promise<string | null> {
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

/**
 * Extra folders that hold checkouts, from IRIS_REPO_ROOTS (separated by the OS path separator). Lets a repo that lives
 * outside the default folders be read. Empty entries are dropped. Pure.
 */
export function parseRepoRoots(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(delimiter)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Parent folders that usually hold checkouts. Only their direct children are checked. */
function scanParents(lock: RepoLock): string[] {
  return [
    join(lock.path, ".."),
    homedir(),
    join(homedir(), "Documents", "GitHub"),
    join(homedir(), "GitHub"),
    join(homedir(), "Argus Runner"),
    join(homedir(), "source"),
    join(homedir(), "repos"),
    join(homedir(), "projects"),
    join(homedir(), "dev"),
    join(homedir(), "code"),
    ...parseRepoRoots(process.env.IRIS_REPO_ROOTS),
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
  for (const recent of recentRepoPaths()) {
    if (existsSync(join(recent, ".git"))) add(recent, readBranch(recent));
  }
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

async function ghRepos(): Promise<{ name: string; slug: string }[]> {
  try {
    const { stdout } = await execFileAsync(
      "gh",
      ["repo", "list", "--limit", "100", "--json", "name,nameWithOwner"],
      { encoding: "utf8", windowsHide: true, timeout: 8000 },
    );
    const rows = JSON.parse(stdout) as { name?: string; nameWithOwner?: string }[];
    return rows
      .filter((r) => r.name && r.nameWithOwner)
      .map((r) => ({ name: r.name!, slug: r.nameWithOwner! }));
  } catch {
    return [];
  }
}

/** Where a GitHub-only repo is cloned for read-only inspection. Never a folder a bot may edit. Pure. */
export function remoteCacheDir(
  slug: string,
  home = process.env.IRIS_HOME || join(homedir(), ".iris"),
): string {
  return join(home, "remote-repos", slug.replace(/[^A-Za-z0-9._-]+/g, "__"));
}

/** A GitHub clone is refreshed after this long, so reads see recent commits without a clone per request. */
const REMOTE_REFRESH_MS = 60 * 60 * 1000;
const remoteInFlight = new Map<string, Promise<string>>();

/**
 * Makes sure a GitHub-only repo is cloned into the read-only cache and returns its folder. A shallow clone, through the
 * PC's existing gh login. Refreshed when older than an hour. Concurrent calls for one repo share one clone.
 */
export function ensureRemoteClone(slug: string): Promise<string> {
  const pending = remoteInFlight.get(slug);
  if (pending) return pending;
  const dir = remoteCacheDir(slug);
  const work = (async () => {
    if (existsSync(join(dir, ".git"))) {
      const head = join(dir, ".git", "FETCH_HEAD");
      const stale = !existsSync(head) || Date.now() - statSync(head).mtimeMs > REMOTE_REFRESH_MS;
      if (stale) {
        // A refresh that fails keeps the copy already on disk.
        await execFileAsync("git", ["-C", dir, "pull", "--ff-only", "--quiet"], {
          windowsHide: true,
          timeout: 120_000,
        }).catch(() => {});
      }
      return dir;
    }
    mkdirSync(join(dir, ".."), { recursive: true });
    try {
      await execFileAsync("gh", ["repo", "clone", slug, dir, "--", "--depth", "1", "--quiet"], {
        windowsHide: true,
        timeout: 180_000,
      });
    } catch (e) {
      throw new Error(
        `Could not fetch GitHub repo ${slug}: ${(e as Error).message.split(/\r?\n/)[0]}`,
      );
    }
    return dir;
  })().finally(() => remoteInFlight.delete(slug));
  remoteInFlight.set(slug, work);
  return work;
}

type Cached = { key: string; at: number; rows: RepoRow[] };
let cache: Cached | null = null;
let inFlight: { key: string; promise: Promise<RepoRow[]> } | null = null;

async function buildCatalog(lock: RepoLock): Promise<RepoRow[]> {
  const [local, gh] = await Promise.all([localRoots(lock), ghRepos()]);
  const have = new Set(local.map((r) => r.name.toLowerCase()));
  const remote: RepoRow[] = gh
    .filter((r) => !have.has(r.name.toLowerCase()))
    .map((r) => ({ name: r.name, path: null, branch: null, cloned: false, slug: r.slug }));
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

/** Default folder for cloning/creating new repos (GitHub Desktop's ~/Documents/GitHub if present). */
export function defaultCloneParent(): string {
  const override = (process.env.IRIS_CLONE_ROOT || "").trim();
  if (override) return override;
  const ghDesktop = join(homedir(), "Documents", "GitHub");
  if (existsSync(ghDesktop)) return ghDesktop;
  return homedir();
}

/** Full-clone a GitHub repo locally into defaultCloneParent() and lock Iris to it. */
export async function cloneGithubRepo(slug: string): Promise<RepoLock> {
  const clean = String(slug || "").trim();
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(clean)) {
    throw new Error("Invalid GitHub repo slug (expected owner/name)");
  }
  const name = clean.split("/")[1]!;
  const parent = defaultCloneParent();
  mkdirSync(parent, { recursive: true });
  const dir = join(parent, name);
  if (!existsSync(join(dir, ".git"))) {
    await execFileAsync("gh", ["repo", "clone", clean, dir], {
      windowsHide: true,
      timeout: 180_000,
    });
  }
  invalidateRepoCatalog();
  return setLockedRepo(dir);
}

/** Create a new GitHub repo, initialize & clone it into defaultCloneParent(), and lock Iris to it. */
export async function createAndCloneRepo(opts: {
  name: string;
  description?: string;
  isPrivate?: boolean;
}): Promise<RepoLock> {
  const name = String(opts.name || "").trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name)) {
    throw new Error("Invalid repository name (use letters, numbers, -, _, or .)");
  }
  const parent = defaultCloneParent();
  mkdirSync(parent, { recursive: true });
  const dir = join(parent, name);
  if (existsSync(dir)) {
    throw new Error(`Folder already exists: ${dir}`);
  }
  const visibility = opts.isPrivate === false ? "--public" : "--private";
  const args = ["repo", "create", name, visibility, "--add-readme", "--clone"];
  const desc = String(opts.description || "").trim();
  if (desc) args.push("--description", desc);
  await execFileAsync("gh", args, {
    cwd: parent,
    windowsHide: true,
    timeout: 60_000,
  });
  invalidateRepoCatalog();
  return setLockedRepo(dir);
}
