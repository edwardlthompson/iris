import { existsSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import { ensureRemoteClone, gitRoot, listLocalRepoRows, listRepoCatalog } from "./repo-catalog.js";
import { filterRepoAccess, repoAccessAllows } from "./repo-access.js";
import { lockedRepo } from "./workspace-lock.js";

export type ResolvedRepo = {
  root: string;
  name: string;
  /** True when the repo is not the folder this turn works in. */
  external: boolean;
  /** True for a GitHub repo cloned only for reading. It is never edited. */
  remote?: boolean;
  error?: string;
};

/**
 * Resolves a repo name or path against the local repo catalog.
 * Returns `fallbackRoot` when `repoArg` is omitted.
 */
export async function resolveCatalogRepo(
  repoArg: string | undefined,
  fallbackRoot = lockedRepo().path,
): Promise<ResolvedRepo> {
  const q = String(repoArg || "").trim();
  if (!q) {
    return { root: fallbackRoot, name: basename(fallbackRoot), external: false };
  }
  const lock = lockedRepo();
  // The locked repo, by its name or folder. A bot pinned to another repo works in that folder, so the lock's folder is a
  // different repo from the bot's: naming it is external there, and it resolves to the lock's folder, not the pinned one.
  const isLocked = q.toLowerCase() === lock.name.toLowerCase() || resolve(q) === resolve(lock.path);
  if (isLocked || resolve(q) === resolve(fallbackRoot)) {
    const root = isLocked ? lock.path : fallbackRoot;
    const name = isLocked ? lock.name : basename(fallbackRoot);
    if (!repoAccessAllows(name)) return notAllowed(q, fallbackRoot);
    return { root, name, external: resolve(root) !== resolve(fallbackRoot) };
  }
  const rows = await listRepoCatalog(lock);
  const hit = rows.find(
    (r) =>
      r.cloned &&
      r.path &&
      (r.name.toLowerCase() === q.toLowerCase() || resolve(r.path) === resolve(q)),
  );
  if (hit?.path) {
    if (!repoAccessAllows(hit.name)) return notAllowed(q, fallbackRoot);
    return {
      root: hit.path,
      name: hit.name,
      external: resolve(hit.path) !== resolve(fallbackRoot),
    };
  }
  // A GitHub repo that is not cloned here: read it from a read-only clone, fetched on first use.
  const remote = rows.find((r) => !r.cloned && r.slug && r.name.toLowerCase() === q.toLowerCase());
  if (remote?.slug) {
    if (!repoAccessAllows(remote.name)) return notAllowed(q, fallbackRoot);
    try {
      return {
        root: await ensureRemoteClone(remote.slug),
        name: remote.name,
        external: true,
        remote: true,
      };
    } catch (e) {
      return {
        root: fallbackRoot,
        name: basename(fallbackRoot),
        external: false,
        error: (e as Error).message,
      };
    }
  }
  // An absolute path to any local git checkout, even one outside the scanned folders: read-only.
  if (isAbsolute(q) && existsSync(q)) {
    const root = await gitRoot(q);
    if (root) {
      if (resolve(root) === resolve(fallbackRoot))
        return { root, name: lock.name, external: false };
      const name = basename(root);
      if (!repoAccessAllows(name)) return notAllowed(q, fallbackRoot);
      return { root, name, external: true };
    }
  }
  return {
    root: fallbackRoot,
    name: basename(fallbackRoot),
    external: false,
    error: `Repo "${q}" not found in local repo catalog or on GitHub.`,
  };
}

/**
 * The refusal for a write, delete or edit aimed at a repo other than the locked one, when the bot may not edit other repos.
 * Nothing asks the phone for it: the bot's setting decides, not an approval.
 */
export function externalWriteRefusal(verb: string, target: string, repoName: string): string {
  return `Permission denied: ${verb} "${target}" in repo "${repoName}" is not allowed. Only the locked repo (the one chosen in Iris) can be edited; other repos are read-only unless the owner allows edits to them for this bot.`;
}

/**
 * Why an edit, write or delete aimed at `resolved` is refused, or null when it may go ahead. The folder the turn works in
 * is always editable. A GitHub copy made for reading is never edited. Another local checkout is edited only when the bot
 * may edit other repos.
 */
export function externalWriteBlock(
  resolved: ResolvedRepo,
  verb: string,
  target: string,
  mayEditOther: boolean,
): string | null {
  if (!resolved.external) return null;
  if (resolved.remote) {
    return `Permission denied: ${verb} "${target}" in repo "${resolved.name}" is not allowed. It is a read-only GitHub copy, not a checkout on this PC.`;
  }
  return mayEditOther ? null : externalWriteRefusal(verb, target, resolved.name);
}

/** A repo outside the running bot's repo list. Says so, so the bot can tell the user rather than retry. */
function notAllowed(q: string, fallbackRoot: string): ResolvedRepo {
  return {
    root: fallbackRoot,
    name: basename(fallbackRoot),
    external: false,
    error: `Repo "${q}" is not in this bot's repo list. Ask the user to tick it in the bot's settings.`,
  };
}

/**
 * Every repo available for read-only inspection: local checkouts, and GitHub repos that are not cloned here (path is
 * null until a read fetches them). Only the locked repo can be edited.
 */
export async function listReadableRepos(): Promise<ReadableRepo[]> {
  return filterRepoAccess(toReadable(await listRepoCatalog(lockedRepo()), true));
}

export type ReadableRepo = {
  name: string;
  path: string | null;
  branch: string | null;
  locked: boolean;
  /** True for a GitHub repo not cloned on this PC yet. */
  remote?: boolean;
};

/**
 * The local checkouts only, with no GitHub lookup. A chat turn lists these before it calls its model, so it does not
 * wait on the network. The full list still comes from listReadableRepos.
 */
export async function listLocalReadableRepos(): Promise<Array<ReadableRepo & { path: string }>> {
  return filterRepoAccess(toReadable(await listLocalRepoRows(lockedRepo()), false)) as Array<
    ReadableRepo & { path: string }
  >;
}

function toReadable(
  rows: Array<{ name: string; path: string | null; branch: string | null; cloned: boolean }>,
  includeRemote: boolean,
): ReadableRepo[] {
  const lock = lockedRepo();
  return rows
    .filter((r) => (r.cloned ? Boolean(r.path) : includeRemote))
    .map((r) =>
      r.cloned
        ? {
            name: r.name,
            path: r.path,
            branch: r.branch,
            locked: resolve(r.path!) === resolve(lock.path),
          }
        : { name: r.name, path: null, branch: null, locked: false, remote: true },
    );
}
