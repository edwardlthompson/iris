import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { readRecentRepos, rememberRepo } from "./recent-repos.js";

export type RepoLock = { path: string; name: string; branch: string | null };

/** The lock is read again after this long, so git is not asked on every request. */
const LOCK_TTL_MS = 10_000;

let cached: { key: string; at: number; lock: RepoLock } | null = null;

function file(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "workspace.json");
}

function recentFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "recent-repos.json");
}

/** The repos this PC has locked Iris to, most recent first. The release watch follows them. */
export function recentRepoPaths(): string[] {
  return readRecentRepos(recentFile());
}

function git(cwd: string, args: string[]): string | null {
  try {
    const out = execFileSync("git", ["-C", cwd, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      // A local rev-parse can take longer than 3 seconds on a loaded Windows machine, and a timeout reads as "not a repo".
      timeout: 10_000,
    });
    return out.trim() || null;
  } catch {
    return null;
  }
}

/** Point Iris at a local checkout. Rejects a path that is not a git root. */
export function setLockedRepo(path: string): RepoLock {
  const root = git(path, ["rev-parse", "--show-toplevel"]);
  if (!root || !existsSync(root)) throw new Error("Not a local git repository");
  const saved = file();
  mkdirSync(dirname(saved), { recursive: true });
  // explicit: the owner chose this repo. A lock the host writes from its own folder has no marker, and repo bots refuse it.
  writeFileSync(saved, JSON.stringify({ path: root, explicit: true }, null, 2));
  rememberRepo(recentFile(), root);
  cached = null;
  return {
    path: root,
    name: basename(root),
    branch: git(root, ["branch", "--show-current"]),
  };
}

function readLock(): RepoLock {
  const saved = file();
  if (existsSync(saved)) {
    try {
      const row = JSON.parse(readFileSync(saved, "utf8")) as { path?: string };
      if (row.path && existsSync(row.path)) {
        return {
          path: row.path,
          name: basename(row.path),
          branch: git(row.path, ["branch", "--show-current"]),
        };
      }
    } catch {
      /* rewrite below */
    }
  }
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]) || process.cwd();
  const lock: RepoLock = {
    path: root,
    name: basename(root),
    branch: git(root, ["branch", "--show-current"]),
  };
  try {
    mkdirSync(dirname(saved), { recursive: true });
    writeFileSync(saved, JSON.stringify({ path: lock.path }, null, 2));
    rememberRepo(recentFile(), lock.path);
  } catch {
    /* still return the lock for this process */
  }
  return lock;
}

/**
 * The repo the owner chose, or null. A lock the host wrote from its own folder does not count, so a repo bot refuses
 * to run until the owner picks a repo. Read from the file on each call, so a repo chosen a moment ago counts.
 */
export function explicitLockPath(): string | null {
  const saved = file();
  if (!existsSync(saved)) return null;
  try {
    const row = JSON.parse(readFileSync(saved, "utf8")) as { path?: unknown; explicit?: unknown };
    if (row.explicit === true && typeof row.path === "string" && existsSync(row.path))
      return row.path;
  } catch {
    /* unreadable: no explicit lock */
  }
  return null;
}

/**
 * The one repository Iris is allowed to edit. Created once from the host's git root. It is read again every
 * few seconds, so the git calls behind it do not block every request.
 */
export function lockedRepo(): RepoLock {
  const key = `${file()}|${process.cwd()}`;
  if (cached && cached.key === key && Date.now() - cached.at < LOCK_TTL_MS) return cached.lock;
  const lock = readLock();
  cached = { key, at: Date.now(), lock };
  return lock;
}

export function repoLockLine(lock = lockedRepo()): string {
  const branch = lock.branch ? ` on branch ${lock.branch}` : "";
  return `Iris repository lock: edit only ${lock.path} (${lock.name}${branch}). You may read other local and GitHub repositories, but do not edit, write, or delete files in any other repository.`;
}

/** Antigravity and Cursor window titles include the open folder name. */
export function titleMatchesRepo(title: string, repoName: string): boolean {
  return title.toLowerCase().includes(repoName.toLowerCase());
}
