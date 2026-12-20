import { scoreToolResultRelevance } from "./supervisor/working-memory.js";

export type CompactableMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | Array<{ type: string; [k: string]: unknown }>;
  tool_call_id?: string;
  tool_calls?: unknown[];
};

function msgLen(m: CompactableMessage): number {
  return typeof m.content === "string" ? m.content.length : JSON.stringify(m.content || "").length;
}

function callChars(m: CompactableMessage): number {
  return m.tool_calls ? JSON.stringify(m.tool_calls).length : 0;
}

/** Size of a conversation in characters: the text of its messages and the arguments of its tool calls. */
export function messageChars(messages: CompactableMessage[]): number {
  return messages.reduce((sum, m) => sum + msgLen(m) + callChars(m), 0);
}

/** A tool result with the middle taken out. The start says what it was and the end holds its summary. */
function elide(text: string, keep: number): string {
  const head = Math.floor(keep * 0.6);
  const tail = keep - head;
  return `${text.slice(0, head)}\n[… ${text.length - keep} characters left out to keep the chat inside the model's context window; run the tool again if you need them …]\n${text.slice(text.length - tail)}`;
}

/**
 * Cuts old tool results down when a conversation grows past `triggerChars`, oldest first, until it is back under
 * `targetChars`. The newest `keepRecent` results stay whole, and nothing but tool results changes, so every
 * call still has its answer. Cutting to a target well below the trigger, not to the trigger, means the next steps
 * only add to the end, so a model server that caches the start of the prompt keeps its cache. Returns how many
 * results it shortened.
 */
export function elideOldToolResults(
  messages: CompactableMessage[],
  opts: {
    triggerChars: number;
    targetChars: number;
    keepRecent?: number;
    keepChars?: number;
    activePaths?: ReadonlySet<string>;
  },
): number {
  let total = messageChars(messages);
  if (total <= opts.triggerChars) return 0;
  const keepChars = opts.keepChars ?? 1_000;
  const toolAt: number[] = [];
  messages.forEach((m, i) => {
    if (m.role === "tool") toolAt.push(i);
  });
  const eligible = toolAt
    .slice(0, Math.max(0, toolAt.length - (opts.keepRecent ?? 2)))
    .sort((a, b) => {
      const ca = typeof messages[a]?.content === "string" ? (messages[a]!.content as string) : "";
      const cb = typeof messages[b]?.content === "string" ? (messages[b]!.content as string) : "";
      const sa = scoreToolResultRelevance(ca, opts.activePaths);
      const sb = scoreToolResultRelevance(cb, opts.activePaths);
      return sa !== sb ? sa - sb : a - b;
    });
  let changed = 0;
  for (const i of eligible) {
    if (total <= opts.targetChars) break;
    const m = messages[i]!;
    // A result that is already small is not worth a marker.
    if (typeof m.content !== "string" || m.content.length <= keepChars * 2) continue;
    const next = elide(m.content, keepChars);
    total -= m.content.length - next.length;
    m.content = next;
    changed += 1;
  }
  return changed;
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
  pinnedWorkingState?: string,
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
    if (!pinnedWorkingState && text.includes("<working_state>")) {
      const wsMatch = /<working_state>[\s\S]*?<\/working_state>/.exec(text);
      if (wsMatch) pinnedWorkingState = wsMatch[0];
    }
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
    pinnedWorkingState || "",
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
