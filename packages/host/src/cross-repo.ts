import { existsSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import { ensureRemoteClone, gitRoot, listLocalRepoRows, listRepoCatalog } from "./repo-catalog.js";
import { filterRepoAccess, repoAccessAllows } from "./repo-access.js";
import { lockedRepo } from "./workspace-lock.js";

export type ResolvedRepo = {
  root: string;
  name: string;
  external: boolean;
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
  if (q.toLowerCase() === lock.name.toLowerCase() || resolve(q) === resolve(fallbackRoot)) {
    if (!repoAccessAllows(lock.name)) return notAllowed(q, fallbackRoot);
    return { root: fallbackRoot, name: lock.name, external: false };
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
      return { root: await ensureRemoteClone(remote.slug), name: remote.name, external: true };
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
 * The refusal for a write, delete or edit aimed at a repo other than the locked one. Other repos are read-only for every
 * bot, at every approval level, so nothing asks the phone for them.
 */
export function externalWriteRefusal(verb: string, target: string, repoName: string): string {
  return `Permission denied: ${verb} "${target}" in repo "${repoName}" is not allowed. Only the locked repo (the one chosen in Iris) can be edited; other repos are read-only.`;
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
