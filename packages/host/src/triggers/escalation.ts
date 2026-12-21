export interface UnackedAlert {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  escalationMinutes: number;
  escalated: boolean;
}

/** Determine which unacknowledged high-priority alerts have exceeded their escalation timeout (C-024). */
export function findDueEscalations(alerts: UnackedAlert[], now = Date.now()): UnackedAlert[] {
  return alerts.filter(
    (a) =>
      !a.escalated && a.escalationMinutes > 0 && now - a.createdAt >= a.escalationMinutes * 60_000,
  );
}

/** Build a configurable evening or weekly rollup digest from run summaries (C-024). */
export function buildRollupDigest(
  kind: "evening" | "weekly",
  entries: Array<{ name: string; ok: boolean; summary: string; at: number }>,
  now = Date.now(),
): { kind: string; count: number; okCount: number; failCount: number; markdown: string } {
  const windowMs = (kind === "evening" ? 24 : 7 * 24) * 3600_000;
  const recent = entries.filter((e) => now - e.at <= windowMs);
  const okCount = recent.filter((e) => e.ok).length;
  const failCount = recent.length - okCount;
  const lines = recent
    .slice(0, 20)
    .map(
      (e) =>
        `- ${e.ok ? "✅" : "⚠️"} **${e.name}**: ${e.summary.replace(/\s+/g, " ").slice(0, 140)}`,
    );
  return {
    kind,
    count: recent.length,
    okCount,
    failCount,
    markdown: `## ${kind === "evening" ? "Evening" : "Weekly"} Digest (${recent.length} runs: ${okCount} ok, ${failCount} failed)\n${lines.join("\n") || "- No runs in this window."}`,
  };
}
