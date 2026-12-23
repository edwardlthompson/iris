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
    // A result that is already small or already elided is not worth shortening again.
    if (
      typeof m.content !== "string" ||
      m.content.length <= keepChars * 2 ||
      m.content.includes("characters left out to keep the chat inside the model's context window")
    ) {
      continue;
    }
    const next = elide(m.content, keepChars);
    total -= m.content.length - next.length;
    m.content = next;
    changed += 1;
  }
  return changed;
}

/**
 * Aligns a compaction cut index so we NEVER orphan `role: "tool"` messages from their preceding
 * `assistant.tool_calls` message, and NEVER touch `messages[0]` (system) or `messages[1]` (task).
 */
export function alignCutEndToSafeBoundary(
  messages: readonly CompactableMessage[],
  rawCutEnd: number,
): number {
  let cut = Math.max(2, Math.min(rawCutEnd, messages.length));
  // If `messages[cut]` is a tool result, step backward until we reach the owning assistant call.
  while (cut > 2 && messages[cut]?.role === "tool") {
    cut -= 1;
  }
  // Never leave a dangling `assistant.tool_calls` inside the removed prefix with tool replies left behind.
  if (cut > 2 && messages[cut - 1]?.role === "assistant" && messages[cut - 1]?.tool_calls?.length) {
    cut -= 1;
  }
  return Math.max(2, cut);
}

/**
 * Overflow-safe trimmer for OOM / `finish_reason: "length"` retries: always keeps `messages[0]`
 * (system) and `messages[1]` (original user task), plus the newest complete tool-pair groups.
 */
export function safeTrimForOverflow(messages: CompactableMessage[], keepTailMessages = 4): boolean {
  if (messages.length <= 2) return false;
  const sys = messages[0]?.role === "system" ? [messages[0]] : [];
  const taskIdx = sys.length;
  const task = messages[taskIdx] ? [messages[taskIdx]!] : [];
  const headerLen = sys.length + task.length;
  if (messages.length <= headerLen + 1) return false;
  let start = Math.max(headerLen, messages.length - keepTailMessages);
  // Step forward past any orphaned leading tool replies so every remaining tool reply has its call.
  while (start < messages.length && messages[start]?.role === "tool") {
    start += 1;
  }
  if (start <= headerLen) return false;
  const kept = [...sys, ...task, ...messages.slice(start)];
  if (kept.length >= messages.length) return false;
  messages.length = 0;
  messages.push(...kept);
  return true;
}

/** Stops infinite condensation loops when repeated compactions fail to shrink below target. */
export class CondensationLoopBreaker {
  private nonShrinking = 0;
  constructor(private readonly maxNonShrinking = 2) {}
  record(beforeChars: number, afterChars: number, targetChars: number): { trip: boolean } {
    if (afterChars <= targetChars || afterChars < beforeChars * 0.85) {
      this.nonShrinking = 0;
      return { trip: false };
    }
    this.nonShrinking += 1;
    return { trip: this.nonShrinking >= this.maxNonShrinking };
  }
  reset(): void {
    this.nonShrinking = 0;
  }
}

/**
 * Caps a single `read_file` tool result for local context budgets while keeping BOTH the top
 * (headers / newest entries in top-first logs like COMPLETED_TASKS.md) and the bottom (newest
 * entries in append-only logs like docs/NEWS_INBOX.md), snapped to line boundaries.
 */
export function capReadResultForLocal(text: string, maxChars: number): string {
  if (text.length <= maxChars || maxChars < 1_000) return text;
  const lines = text.split("\n");
  if (lines.length < 6) return elide(text, Math.max(400, maxChars - 160));
  const headBudget = Math.floor(maxChars * 0.55);
  const tailBudget = Math.floor(maxChars * 0.35);
  const head: string[] = [];
  let headLen = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i]!;
    if (head.length > 0 && headLen + l.length + 1 > headBudget) break;
    head.push(l);
    headLen += l.length + 1;
  }
  const tail: string[] = [];
  let tailLen = 0;
  for (let i = lines.length - 1; i >= head.length; i -= 1) {
    const l = lines[i]!;
    if (tail.length > 0 && tailLen + l.length + 1 > tailBudget) break;
    tail.unshift(l);
    tailLen += l.length + 1;
  }
  const omittedCount = lines.length - head.length - tail.length;
  if (omittedCount <= 0) return text;
  const firstOmittedLine = /^(\d+)\|/.exec(lines[head.length] ?? "")?.[1];
  const hint = firstOmittedLine
    ? `Pass start=${firstOmittedLine} count=120 (or use grep_search) to read them.`
    : "Use read_file with start/count or grep_search to read them.";
  return `${head.join("\n")}\n[… ${omittedCount} middle lines omitted to fit local context (${text.length} chars total). ${hint} …]\n${tail.join("\n")}`;
}

/**
 * Keeps a single `<working_state>` message pinned right after system+task (`messages[2]`) even when
 * only `elideOldToolResults` ran (without full middle compaction). Updates in place so it never stacks.
 */
export function upsertPinnedWorkingState(
  messages: CompactableMessage[],
  pinnedState: string,
): boolean {
  const block = String(pinnedState || "").trim();
  if (!block || messages.length <= 2) return false;
  for (let i = 2; i < messages.length; i += 1) {
    const m = messages[i]!;
    if (
      m.role === "user" &&
      typeof m.content === "string" &&
      m.content.includes("<working_state>")
    ) {
      const next = m.content.replace(/<working_state>[\s\S]*?<\/working_state>/, block);
      if (next === m.content) return false;
      m.content = next;
      return true;
    }
  }
  messages.splice(2, 0, { role: "user", content: block });
  return true;
}

/**
 * Structured context compaction: keeps system + initial user prompt intact, never splits tool
 * call/result pairs, summarizes older reads/edits/errors into a structured handoff, and handles
 * oversized short histories (`length <= keepTail + 3`) by aggressively eliding stale tool results.
 */
export function compactMessages(
  messages: CompactableMessage[],
  maxChars = 320_000,
  keepTail = 14,
  pinnedWorkingState?: string,
): boolean {
  const total = messageChars(messages);
  if (total <= maxChars) return false;

  if (messages.length <= keepTail + 3) {
    // Even short histories can exceed 16K–32K from 1–2 giant file reads; shrink tool results safely.
    let elided = elideOldToolResults(messages, {
      triggerChars: maxChars,
      targetChars: Math.floor(maxChars * 0.6),
      keepRecent: 1,
      keepChars: 400,
    });
    // If keeping the newest tool result still exceeds `maxChars` (e.g. one 19 KB read inside a 17 KB budget),
    // shorten it too instead of leaving the prompt oversized and tripping CondensationLoopBreaker.
    if (messageChars(messages) > maxChars) {
      elided += elideOldToolResults(messages, {
        triggerChars: maxChars,
        targetChars: Math.floor(maxChars * 0.6),
        keepRecent: 0,
        keepChars: Math.max(1_200, Math.min(4_000, Math.floor(maxChars * 0.25))),
      });
    }
    return elided > 0;
  }

  const cutEnd = alignCutEndToSafeBoundary(messages, messages.length - keepTail);
  if (cutEnd <= 2) {
    let elided = elideOldToolResults(messages, {
      triggerChars: maxChars,
      targetChars: Math.floor(maxChars * 0.6),
      keepRecent: 1,
      keepChars: 400,
    });
    if (messageChars(messages) > maxChars) {
      elided += elideOldToolResults(messages, {
        triggerChars: maxChars,
        targetChars: Math.floor(maxChars * 0.6),
        keepRecent: 0,
        keepChars: Math.max(1_200, Math.min(4_000, Math.floor(maxChars * 0.25))),
      });
    }
    return elided > 0;
  }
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
