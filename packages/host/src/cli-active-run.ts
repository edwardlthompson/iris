/** The command-line turns running now. Stop from the phone cancels each of them. */
const running = new Set<() => void>();

/** Registers a running turn's cancel. The returned function forgets the turn when it ends. */
export function trackCliRun(cancel: () => void): () => void {
  running.add(cancel);
  return () => {
    running.delete(cancel);
  };
}

/** Cancels every running turn. Returns how many were running. */
export function stopCliRuns(): number {
  const cancels = [...running];
  for (const cancel of cancels) cancel();
  return cancels.length;
}
