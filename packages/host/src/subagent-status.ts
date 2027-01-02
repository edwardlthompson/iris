/**
 * The status view for background subagents (STR-06). It counts children by state and lists the running ones first, newest
 * first, with how long each has been going. It reads only what the subagent store already holds.
 */
import type { BackgroundSubagent } from "./pool-subagent-background.js";

export type SubagentStatusView = {
  counts: { running: number; done: number; error: number };
  lines: string[];
};

export function subagentStatusView(
  list: readonly BackgroundSubagent[],
  now: number,
): SubagentStatusView {
  const counts = { running: 0, done: 0, error: 0 };
  for (const s of list) counts[s.status] += 1;
  const ordered = [...list].sort(
    (a, b) =>
      Number(b.status === "running") - Number(a.status === "running") || b.startedAt - a.startedAt,
  );
  const lines = ordered.map((s) => {
    const seconds = Math.max(0, Math.round(((s.endedAt ?? now) - s.startedAt) / 1000));
    return `${s.status} · ${s.role} · ${seconds}s · ${s.id}`;
  });
  return { counts, lines };
}
