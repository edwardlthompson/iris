export type CompactableMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | Array<{ type: string; [k: string]: unknown }>;
  tool_call_id?: string;
  tool_calls?: unknown[];
};

function msgLen(m: CompactableMessage): number {
  return typeof m.content === "string" ? m.content.length : JSON.stringify(m.content || "").length;
}

/**
 * Structured context compaction: keeps system + initial user prompt intact, summarizes older
 * reads/edits/errors into a single structured handoff when total chars exceed maxChars, and
 * preserves the latest keepTail messages verbatim.
 */
export function compactMessages(
  messages: CompactableMessage[],
  maxChars = 320_000,
  keepTail = 14,
): boolean {
  const total = messages.reduce((sum, m) => sum + msgLen(m), 0);
  if (total <= maxChars || messages.length <= keepTail + 3) return false;

  const cutEnd = Math.max(2, messages.length - keepTail);
  const middle = messages.slice(2, cutEnd);
  const edited = new Set<string>();
  const read = new Set<string>();
  const errors: string[] = [];

  for (const m of middle) {
    const text = typeof m.content === "string" ? m.content : "";
    for (const hit of text.matchAll(/(?:Edited|Wrote|Applied)\s+([^\s(]+)/g)) {
      if (hit[1]) edited.add(hit[1]);
    }
    if (m.role === "tool" && /^[^\s\n]+\n\d+\s+lines,/.test(text)) {
      read.add(text.split("\n")[0] || "");
    }
    if (/^(?:Edit failed:|Command failed:|⚠)/m.test(text)) {
      errors.push(text.split("\n").slice(0, 2).join(" ").slice(0, 160));
    }
  }

  const summary = [
    `[Compacted ${middle.length} earlier messages to preserve context budget]`,
    edited.size ? `Files modified: ${[...edited].join(", ")}` : "Files modified: none yet",
    read.size ? `Files read: ${[...read].slice(0, 25).join(", ")}` : "",
    errors.length ? `Recent errors seen:\n- ${errors.slice(-5).join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  messages.splice(2, cutEnd - 2, { role: "user", content: summary });
  return true;
}
