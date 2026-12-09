import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
}

export interface CostLeaderboardRow {
  targetId: string;
  targetLabel: string;
  costUsd: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  lastTs: number;
  models: string[];
}

export interface CostWindowSummary {
  totals: { costUsd: number; turns: number; inputTokens: number; outputTokens: number };
  repos: CostLeaderboardRow[];
  chats: CostLeaderboardRow[];
  bots: CostLeaderboardRow[];
  images: CostLeaderboardRow[];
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

const DEFAULT_LEDGER_PATH = path.join(os.homedir(), ".iris", "cost-ledger.jsonl");
const DAY_MS = 86_400_000;
const WINDOW_MS: Record<CostWindowKey, number> = {
  daily: DAY_MS,
  weekly: 7 * DAY_MS,
  monthly: 30 * DAY_MS,
  yearly: 365 * DAY_MS,
  all: Number.POSITIVE_INFINITY,
};

export function recordCostEntry(entry: CostLedgerEntry, filePath = DEFAULT_LEDGER_PATH): void {
  if (filePath === DEFAULT_LEDGER_PATH && process.env.VITEST) return;
  const clean: CostLedgerEntry = {
    ts: Number.isFinite(entry.ts) ? entry.ts : Date.now(),
    kind: entry.kind,
    targetId: String(entry.targetId || "unknown"),
    targetLabel: String(entry.targetLabel || entry.targetId || "unknown"),
    ...(entry.model ? { model: String(entry.model) } : {}),
    inputTokens: Math.max(0, Number(entry.inputTokens || 0)),
    outputTokens: Math.max(0, Number(entry.outputTokens || 0)),
    costUsd: Math.max(0, Number(entry.costUsd || 0)),
    turns: Math.max(0, Number(entry.turns ?? 1)),
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(clean)}\n`, "utf8");
}

export function readCostEntries(filePath = DEFAULT_LEDGER_PATH): CostLedgerEntry[] {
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
      // ignore malformed trailing line
    }
  }
  return out;
}

function summarizeWindow(entries: CostLedgerEntry[], cutoffTs: number): CostWindowSummary {
  const totals = { costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0 };
  const maps: Record<CostKind, Map<string, CostLeaderboardRow & { modelSet: Set<string> }>> = {
    repo: new Map(),
    chat: new Map(),
    bot: new Map(),
    image: new Map(),
  };

  for (const e of entries) {
    if ((e.ts || 0) < cutoffTs) continue;
    const cost = Math.max(0, Number(e.costUsd || 0));
    const turns = Math.max(0, Number(e.turns ?? 1));
    const inTok = Math.max(0, Number(e.inputTokens || 0));
    const outTok = Math.max(0, Number(e.outputTokens || 0));

    totals.costUsd += cost;
    totals.turns += turns;
    totals.inputTokens += inTok;
    totals.outputTokens += outTok;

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
  };
}

export function queryCostLeaderboard(
  nowMs = Date.now(),
  filePath = DEFAULT_LEDGER_PATH,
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
      tokens: row.inputTokens + row.outputTokens,
      costUsd: row.costUsd,
      lastTs: row.lastTs,
    };
  }
  return { generatedAt: nowMs, windows, chatUsage };
}
