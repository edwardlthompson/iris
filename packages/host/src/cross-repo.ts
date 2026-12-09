import { basename, resolve } from "node:path";
import { listRepoCatalog } from "./repo-catalog.js";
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
    return { root: fallbackRoot, name: lock.name, external: false };
  }
  const rows = await listRepoCatalog(lock);
  const hit = rows.find(
    (r) =>
      r.cloned &&
      r.path &&
      (r.name.toLowerCase() === q.toLowerCase() || resolve(r.path) === resolve(q)),
  );
  if (!hit || !hit.path) {
    return {
      root: fallbackRoot,
      name: basename(fallbackRoot),
      external: false,
      error: `Repo "${q}" not found in local repo catalog.`,
    };
  }
  return {
    root: hit.path,
    name: hit.name,
    external: resolve(hit.path) !== resolve(fallbackRoot),
  };
}

/** Lists all local checkouts available for read-only inspection or web viewing. */
export async function listReadableRepos(): Promise<
  Array<{ name: string; path: string; branch: string | null; locked: boolean }>
> {
  const lock = lockedRepo();
  const rows = await listRepoCatalog(lock);
  return rows
    .filter((r): r is { name: string; path: string; branch: string | null; cloned: boolean } =>
      Boolean(r.cloned && r.path),
    )
    .map((r) => ({
      name: r.name,
      path: r.path,
      branch: r.branch,
      locked: resolve(r.path) === resolve(lock.path),
    }));
}
