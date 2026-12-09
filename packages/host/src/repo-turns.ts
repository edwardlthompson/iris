/**
 * Repos with a turn running now. A count, so two turns in one repo keep it busy until both end. A release celebration
 * waits for an idle repo; onRepoIdle tells the waiting events when one goes idle.
 */
const running = new Map<string, number>();
const idleListeners = new Set<(repoPath: string) => void>();

function key(repoPath: string): string {
  return repoPath.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function repoTurnStarted(repoPath: string): void {
  const k = key(repoPath);
  running.set(k, (running.get(k) ?? 0) + 1);
}

export function repoTurnEnded(repoPath: string): void {
  const k = key(repoPath);
  const left = (running.get(k) ?? 0) - 1;
  if (left > 0) {
    running.set(k, left);
    return;
  }
  if (!running.has(k)) return;
  running.delete(k);
  for (const listener of idleListeners) {
    try {
      listener(repoPath);
    } catch {
      /* a listener must not stop the turn that is ending */
    }
  }
}

export function repoTurnBusy(repoPath: string): boolean {
  return running.has(key(repoPath));
}

/** True while a turn runs in any repo. A host restart stops every turn, so it checks this first. */
export function anyRepoTurnBusy(): boolean {
  return running.size > 0;
}

/** Calls the listener each time a repo goes from busy to idle. Returns the function that stops it. */
export function onRepoIdle(listener: (repoPath: string) => void): () => void {
  idleListeners.add(listener);
  return () => {
    idleListeners.delete(listener);
  };
}
