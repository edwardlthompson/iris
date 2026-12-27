import { readBotThread } from "./bot-threads.js";

/** Inject a compact digest of the previous bot/schedule reply so scheduled runs highlight changes. */
export function buildDeltaPrompt(threadId: string, basePrompt: string): string {
  const entries = readBotThread(threadId, 20);
  const lastBot = [...entries]
    .reverse()
    .find((e) => (e.role === "bot" || e.role === "schedule") && e.ok !== false && e.text);
  if (!lastBot) return basePrompt;
  const excerpt = lastBot.text.trim().slice(0, 6_000);
  return `${basePrompt}\n\n[Previous run summary — avoid repeating unchanged items; highlight what is new or changed since this run:]\n${excerpt}`;
}

function tokenSet(text: string): Set<string> {
  return new Set(
    String(text || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4),
  );
}

/** Determine whether a scheduled run notification should fire given notifyMode ("always" | "change" | "error"). */
export function shouldNotifySchedule(
  prevText: string | undefined,
  nextText: string,
  ok: boolean,
  notifyMode?: string,
): boolean {
  if (!ok) return true;
  if (notifyMode === "error") return false;
  if (notifyMode !== "change") return true;
  if (/\[NO_CHANGE\]/i.test(nextText)) return false;
  if (!prevText) return true;
  const a = tokenSet(prevText);
  const b = tokenSet(nextText);
  if (!a.size || !b.size) return true;
  let shared = 0;
  for (const w of b) if (a.has(w)) shared += 1;
  const jaccard = shared / (a.size + b.size - shared);
  return jaccard < 0.85;
}
