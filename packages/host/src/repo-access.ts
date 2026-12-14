import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The repos a running bot may reach, by name. A bot turn runs inside this scope, so every repo lookup made during the
 * turn (the prompt's repo list, the catalog tools and the CLI folder) sees the same list. Outside a bot turn the scope is
 * empty and nothing is filtered, so the phone's own actions are not affected.
 */
type RepoAccessStore = { names: ReadonlySet<string> } | undefined;

const store = new AsyncLocalStorage<RepoAccessStore>();

/**
 * Runs `fn` with the repo names a bot may reach. `undefined` means every local repo (the default for a bot that was never
 * given a list). A list narrows the reach to exactly those names, matched without regard to case.
 */
export function runWithRepoAccess<T>(
  names: string[] | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  const scoped: RepoAccessStore =
    names === undefined ? undefined : { names: new Set(names.map((n) => n.toLowerCase())) };
  return store.run(scoped, fn);
}

/** True when the running bot may reach a repo with this name. Outside a bot turn every repo is allowed. */
export function repoAccessAllows(name: string): boolean {
  const scoped = store.getStore();
  return !scoped || scoped.names.has(String(name).toLowerCase());
}

/** Keeps only the rows the running bot may reach. */
export function filterRepoAccess<T extends { name: string }>(rows: T[]): T[] {
  return rows.filter((r) => repoAccessAllows(r.name));
}

/**
 * Whether the running bot may edit files in a local repo other than the one it is locked to. The owner turns this on for a
 * Repo Agent, in the bot's settings. Outside a bot turn it is off, so chat and the phone's own actions keep the lock.
 */
const editStore = new AsyncLocalStorage<boolean>();

/** Runs `fn` with the bot's "edit other repos" setting. Off unless `allowed` is true. */
export function runWithEditOtherRepos<T>(allowed: boolean, fn: () => Promise<T>): Promise<T> {
  return editStore.run(allowed === true, fn);
}

/** True when the running bot may edit a local repo other than the locked one. Off outside a bot turn. */
export function editOtherReposAllowed(): boolean {
  return editStore.getStore() === true;
}
