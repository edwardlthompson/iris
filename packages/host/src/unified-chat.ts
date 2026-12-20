import { listConversations, type ChatItem } from "@iris/adapter-cursor";
import { listAntigravityHistory } from "@iris/adapter-antigravity";
import {
  readCursorThreadEvents,
  readCursorUnifiedEvents,
  type UnifiedEvent,
} from "./sources-cursor.js";
import {
  listAntigravityBrainConversations,
  readAntigravityThreadEvents,
} from "./sources-antigravity.js";
import {
  listClaudeConversations,
  readClaudeThreadEvents,
  readIrisLogEvents,
} from "./sources-claude-iris.js";
import { lockedRepo } from "./workspace-lock.js";
import { cachedChatView } from "./chat-view-cache.js";

function normKey(k: string, text: string): string {
  return `${k}:${text.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120)}`;
}

export function fmtTime(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  try {
    return new Date(ts)
      .toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .replace(/\s*·\s*/g, " ");
  } catch {
    return "";
  }
}

function legDisplayName(leg: string): string {
  if (leg === "venice") return "Venice Pool";
  if (leg === "cursor") return "Grok Build";
  if (leg === "claude") return "Claude Code";
  if (leg === "antigravity") return "Antigravity";
  if (leg === "grok") return "Grok Build";
  if (leg === "codex") return "OpenAI Codex";
  if (leg === "opencode") return "OpenCode";
  if (leg === "aider") return "Aider";
  if (leg === "cline") return "Cline";
  return leg;
}

function formatItem(ev: UnifiedEvent): ChatItem {
  const time = fmtTime(ev.ts);
  const sourceName = legDisplayName(ev.source);
  const tag = [sourceName, ev.model, ev.effort, ev.project, time].filter(Boolean).join(" · ");
  const text =
    ev.k === "tool" && !ev.t.includes("\n") && ev.t.length < 140
      ? `[${tag}] ${ev.t}`
      : `[${tag}]\n${ev.t}`;
  return {
    k: ev.k,
    t: text,
    body: ev.t,
    program: legDisplayName(ev.source),
    ...(ev.model ? { model: ev.model } : {}),
    ...(ev.effort ? { effort: ev.effort } : {}),
    ...(ev.project ? { project: ev.project } : {}),
    ...(time ? { time } : {}),
    ts: ev.ts,
    ...(ev.branch ? { branch: ev.branch } : {}),
  };
}

/** Tool steps kept in the unified view. Prompts and replies have their own, larger cap. */
export const UNIFIED_STEP_LIMIT = 180;
/** Prompts and replies kept in the unified view. The codebot's whole record fits well inside this. */
export const UNIFIED_CHAT_LIMIT = 2000;

/**
 * Keep the newest prompts and replies and the newest tool steps, each under its own cap, in time order.
 * Tool steps are far more numerous than prompts, so one shared cap let them push every older prompt
 * and reply out of view. Pure.
 */
export function keepChatTurns(
  events: UnifiedEvent[],
  stepLimit = UNIFIED_STEP_LIMIT,
  chatLimit = UNIFIED_CHAT_LIMIT,
): UnifiedEvent[] {
  const chat = events.filter((e) => e.k !== "tool").slice(-chatLimit);
  const steps = events.filter((e) => e.k === "tool").slice(-stepLimit);
  return [...chat, ...steps].sort((a, b) => a.ts - b.ts || a.seq - b.seq);
}

/**
 * The unified view. `since` (epoch ms) starts a fresh chat: only events at or after it are shown,
 * so a New chat does not bring the older transcript back on the next poll. 0 shows everything.
 */
export function buildUnifiedChat(since = 0): { id: string; title: string; items: ChatItem[] } {
  // Only include Cursor/Iris-owned turns; never leak external Antigravity or Claude Code GUI chats into Coding chat.
  const ideEvents = [...readCursorUnifiedEvents()].filter(
    (e) => !(e.k === "human" && /^Iris repository lock:/i.test(e.t.trim())),
  );
  const irisEvents = readIrisLogEvents();
  // Index once: the old per-event find() was O(IDE events × Iris rows) on every poll.
  const modelByKey = new Map<string, UnifiedEvent>();
  for (const row of irisEvents) {
    if (row.model) {
      const key = normKey(row.k, row.t);
      if (!modelByKey.has(key)) modelByKey.set(key, row);
    }
  }
  for (const ev of ideEvents) {
    const hit = modelByKey.get(normKey(ev.k, ev.t));
    if (!hit) continue;
    if (hit.model) ev.model = hit.model;
    if (hit.effort) ev.effort = hit.effort;
    if (hit.branch) ev.branch = hit.branch;
  }
  const seen = new Set(ideEvents.map((e) => normKey(e.k, e.t)));
  const extra = irisEvents.filter((e) => !seen.has(normKey(e.k, e.t)));
  const merged = keepChatTurns(
    [...ideEvents, ...extra]
      .filter((e) => e.ts >= since)
      .sort((a, b) => a.ts - b.ts || a.seq - b.seq),
  );
  return { id: "unified", title: "Unified · All sources", items: merged.map(formatItem) };
}

export function loadChatView(
  id?: string,
  since = 0,
): {
  source: string;
  id: string;
  title: string;
  items: ChatItem[];
} {
  const key = since > 0 && (!id || id === "unified") ? `unified@${since}` : id || "unified";
  return cachedChatView(key, () => readChatView(id, since));
}

function readChatView(
  id?: string,
  since = 0,
): {
  source: string;
  id: string;
  title: string;
  items: ChatItem[];
} {
  if (!id || id === "unified") {
    const u = buildUnifiedChat(since);
    return { source: "unified", ...u };
  }
  if (id.startsWith("ag:")) {
    const th = readAntigravityThreadEvents(id);
    return { source: "antigravity", id, title: th.title, items: th.events.map(formatItem) };
  }
  if (id.startsWith("claude:")) {
    const th = readClaudeThreadEvents(id);
    return { source: "claude", id, title: th.title, items: th.events.map(formatItem) };
  }
  const th = readCursorThreadEvents(id);
  return { source: "cursor", id, title: th.title, items: th.events.map(formatItem) };
}

export function historyForRepo<T extends { id: string; title: string; project: string }>(
  rows: T[],
  repoName: string,
): T[] {
  const name = repoName.toLowerCase();
  return rows
    .filter(
      (row) => row.id === "unified" || `${row.title} ${row.project}`.toLowerCase().includes(name),
    )
    .map((row) => (row.id === "unified" ? { ...row, title: repoName, project: repoName } : row));
}

export async function listAllHistory() {
  const cursorChats = listConversations(20).map((c) => ({
    id: c.id,
    title: c.title,
    project: c.project || "Cursor",
    mtimeMs: c.mtimeMs,
  }));
  const brainAg = listAntigravityBrainConversations(12);
  const cdpAg = (await listAntigravityHistory().catch(() => [])).map((c) => ({
    id: `ag:${c.id}`,
    title: c.title,
    project: "Antigravity",
    mtimeMs: c.mtimeMs || Date.now() - 1000,
  }));
  const agIds = new Set(brainAg.map((c) => c.id));
  const claudeChats = listClaudeConversations(10);
  const combined = [
    ...brainAg,
    ...cdpAg.filter((c) => !agIds.has(c.id)),
    ...cursorChats,
    ...claudeChats,
  ].sort((a, b) => b.mtimeMs - a.mtimeMs);
  const lockName = lockedRepo().name;
  return historyForRepo(
    [
      {
        id: "unified",
        title: lockName,
        project: lockName,
        mtimeMs: Number.MAX_SAFE_INTEGER,
      },
      ...combined,
    ],
    lockName,
  );
}
