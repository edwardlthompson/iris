import fs from "node:fs";
import path from "node:path";
import { breakdownBy, entryTokens, type BreakdownRow } from "./cost-breakdown.js";
import { irisHome } from "./iris-home.js";

export type CostKind = "repo" | "chat" | "bot" | "image";
export type CostWindowKey = "daily" | "weekly" | "monthly" | "yearly" | "all";

export interface CostLedgerEntry {
  ts: number;
  kind: CostKind;
  targetId: string;
  targetLabel: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  turns?: number;
  /** The effort level the turn ran at, as the message's report shows it. */
  effort?: string | undefined;
  /** The turn's total token report, cache included. Absent on entries written before it was kept. */
  totalTokens?: number | undefined;
  /** Prompt-cache read tokens reported by the provider/CLI, when available. */
  cacheReadTokens?: number | undefined;
  /** Prompt-cache write/creation tokens reported by the provider/CLI, when available. */
  cacheWriteTokens?: number | undefined;
  /** Reasoning/thinking output tokens reported by the provider/CLI, when available. */
  reasoningTokens?: number | undefined;
  /** Tool name if this entry attributes cost/usage to a specific tool call (A-103). */
  tool?: string | undefined;
}

export interface CostLeaderboardRow {
  targetId: string;
  targetLabel: string;
  costUsd: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  tokens: number;
  lastTs: number;
  models: string[];
}

export interface CostWindowSummary {
  totals: {
    costUsd: number;
    turns: number;
    inputTokens: number;
    outputTokens: number;
    tokens: number;
  };
  repos: CostLeaderboardRow[];
  byTool?: BreakdownRow[];
  chats: CostLeaderboardRow[];
  bots: CostLeaderboardRow[];
  images: CostLeaderboardRow[];
  byModel: BreakdownRow[];
  byEffort: BreakdownRow[];
}

export interface PersistentChatUsage {
  turns: number;
  tokens: number;
  costUsd: number;
  lastTs: number;
}

export interface CostLeaderboardReport {
  generatedAt: number;
  windows: Record<CostWindowKey, CostWindowSummary>;
  chatUsage: Record<string, PersistentChatUsage>;
}

const defaultLedgerPath = (): string => path.join(irisHome(), "cost-ledger.jsonl");
const DAY_MS = 86_400_000;
const WINDOW_MS: Record<CostWindowKey, number> = {
  daily: DAY_MS,
  weekly: 7 * DAY_MS,
  monthly: 30 * DAY_MS,
  yearly: 365 * DAY_MS,
  all: Number.POSITIVE_INFINITY,
};

export function recordCostEntry(entry: CostLedgerEntry, filePath = defaultLedgerPath()): void {
  if (filePath === defaultLedgerPath() && process.env.VITEST) return;
  const clean: CostLedgerEntry = {
    ts: Number.isFinite(entry.ts) ? entry.ts : Date.now(),
    kind: entry.kind,
    targetId: String(entry.targetId || "unknown"),
    targetLabel: String(entry.targetLabel || entry.targetId || "unknown"),
    ...(entry.model ? { model: String(entry.model) } : {}),
    ...(entry.effort ? { effort: String(entry.effort) } : {}),
    ...(entry.tool ? { tool: String(entry.tool) } : {}),
    ...(Number(entry.totalTokens) > 0
      ? { totalTokens: Math.max(0, Number(entry.totalTokens)) }
      : {}),
    ...(Number(entry.cacheReadTokens) > 0
      ? { cacheReadTokens: Math.max(0, Number(entry.cacheReadTokens)) }
      : {}),
    ...(Number(entry.cacheWriteTokens) > 0
      ? { cacheWriteTokens: Math.max(0, Number(entry.cacheWriteTokens)) }
      : {}),
    ...(Number(entry.reasoningTokens) > 0
      ? { reasoningTokens: Math.max(0, Number(entry.reasoningTokens)) }
      : {}),
    inputTokens: Math.max(0, Number(entry.inputTokens || 0)),
    outputTokens: Math.max(0, Number(entry.outputTokens || 0)),
    costUsd: Math.max(0, Number(entry.costUsd || 0)),
    turns: Math.max(0, Number(entry.turns ?? 1)),
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(clean)}\n`, "utf8");
}

/**
 * The ledger rows for one turn: the chat it ran in, and the repo it ran against when there is one. A turn with no
 * chat id is counted under "unified", as the chat's own rows are.
 */
export function turnCostEntries(turn: {
  ts: number;
  chatId?: string | undefined;
  repoName?: string | undefined;
  repoPath?: string | undefined;
  model: string;
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  costUsd?: number | undefined;
  effort?: string | undefined;
  totalTokens?: number | undefined;
}): CostLedgerEntry[] {
  const chatId = turn.chatId || "unified";
  const base = {
    ts: turn.ts,
    model: turn.model,
    inputTokens: turn.inputTokens ?? 0,
    outputTokens: turn.outputTokens ?? 0,
    costUsd: turn.costUsd ?? 0,
    turns: 1,
    ...(turn.effort ? { effort: turn.effort } : {}),
    ...(turn.totalTokens ? { totalTokens: turn.totalTokens } : {}),
  };
  const rows: CostLedgerEntry[] = [
    {
      ...base,
      kind: "chat",
      targetId: chatId,
      targetLabel: turn.repoName ? `${turn.repoName} · ${chatId.slice(0, 8)}` : chatId,
    },
  ];
  if (turn.repoPath) {
    rows.push({
      ...base,
      kind: "repo",
      targetId: turn.repoPath,
      targetLabel: turn.repoName || turn.repoPath,
    });
  }
  return rows;
}

export function readCostEntries(filePath = defaultLedgerPath()): CostLedgerEntry[] {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  const out: CostLedgerEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as CostLedgerEntry;
      if (parsed && typeof parsed.kind === "string" && typeof parsed.targetId === "string") {
        out.push(parsed);
      }
    } catch {
      // best-effort: a malformed line is skipped. The ledger is append-only, so one bad line never hides the others.
    }
  }
  return out;
}

function summarizeWindow(entries: CostLedgerEntry[], cutoffTs: number): CostWindowSummary {
  const totals = { costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0, tokens: 0 };
  const inWindow: CostLedgerEntry[] = [];
  const maps: Record<CostKind, Map<string, CostLeaderboardRow & { modelSet: Set<string> }>> = {
    repo: new Map(),
    chat: new Map(),
    bot: new Map(),
    image: new Map(),
  };

  for (const e of entries) {
    if ((e.ts || 0) < cutoffTs) continue;
    inWindow.push(e);
    const cost = Math.max(0, Number(e.costUsd || 0));
    const turns = Math.max(0, Number(e.turns ?? 1));
    const inTok = Math.max(0, Number(e.inputTokens || 0));
    const outTok = Math.max(0, Number(e.outputTokens || 0));
    const tok = entryTokens(e);

    totals.costUsd += cost;
    totals.turns += turns;
    totals.inputTokens += inTok;
    totals.outputTokens += outTok;
    totals.tokens += tok;

    const bucket = maps[e.kind];
    if (!bucket) continue;
    let row = bucket.get(e.targetId);
    if (!row) {
      row = {
        targetId: e.targetId,
        targetLabel: e.targetLabel || e.targetId,
        costUsd: 0,
        turns: 0,
        inputTokens: 0,
        outputTokens: 0,
        tokens: 0,
        lastTs: 0,
        models: [],
        modelSet: new Set(),
      };
      bucket.set(e.targetId, row);
    }
    if (e.targetLabel) row.targetLabel = e.targetLabel;
    row.costUsd += cost;
    row.turns += turns;
    row.inputTokens += inTok;
    row.outputTokens += outTok;
    row.tokens += tok;
    if ((e.ts || 0) > row.lastTs) row.lastTs = e.ts || 0;
    if (e.model) row.modelSet.add(e.model);
  }

  const sortRows = (m: Map<string, CostLeaderboardRow & { modelSet: Set<string> }>) =>
    [...m.values()]
      .map(({ modelSet, ...rest }) => ({ ...rest, models: [...modelSet] }))
      .sort(
        (a, b) =>
          b.costUsd - a.costUsd ||
          b.turns - a.turns ||
          b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens),
      );

  return {
    totals,
    repos: sortRows(maps.repo),
    chats: sortRows(maps.chat),
    bots: sortRows(maps.bot),
    images: sortRows(maps.image),
    byModel: breakdownBy(inWindow, (e) => e.model || "Unknown model"),
    byEffort: breakdownBy(inWindow, (e) => e.effort || "Default effort"),
    byTool: breakdownBy(inWindow, (e) => e.tool || e.kind),
  };
}

export function queryCostLeaderboard(
  nowMs = Date.now(),
  filePath = defaultLedgerPath(),
): CostLeaderboardReport {
  const entries = readCostEntries(filePath);
  const windows = {
    daily: summarizeWindow(entries, nowMs - WINDOW_MS.daily),
    weekly: summarizeWindow(entries, nowMs - WINDOW_MS.weekly),
    monthly: summarizeWindow(entries, nowMs - WINDOW_MS.monthly),
    yearly: summarizeWindow(entries, nowMs - WINDOW_MS.yearly),
    all: summarizeWindow(entries, 0),
  };
  const chatUsage: Record<string, PersistentChatUsage> = {};
  for (const row of windows.all.chats) {
    chatUsage[row.targetId] = {
      turns: row.turns,
      tokens: row.tokens,
      costUsd: row.costUsd,
      lastTs: row.lastTs,
    };
  }
  return { generatedAt: nowMs, windows, chatUsage };
}
