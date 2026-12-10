export type BotThreadLike = {
  role: string;
  text?: string | undefined;
  ok?: boolean | undefined;
  at?: number | undefined;
};

/**
 * Compact long-running bot threads (e.g. 30+ turns) into a concise earlier digest plus the
 * latest keepTail messages so per-run token cost stays flat as threads grow.
 */
export function compactBotHistory<T extends BotThreadLike>(
  entries: T[],
  maxEntries = 24,
  keepTail = 14,
): { digest: string; recent: T[] } {
  if (entries.length <= maxEntries) return { digest: "", recent: entries };
  const older = entries.slice(0, entries.length - keepTail);
  const recent = entries.slice(entries.length - keepTail);
  const bullets: string[] = [];
  for (const e of older) {
    if (!e.text) continue;
    const firstLine = e.text.trim().split(/\r?\n/)[0]?.slice(0, 140) || "";
    if (firstLine) bullets.push(`- ${e.role}: ${firstLine}`);
  }
  const digest = bullets.length
    ? `[Earlier bot conversation digest (${older.length} messages)]\n${bullets.slice(-12).join("\n")}`
    : "";
  return { digest, recent };
}
