import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { monthKey } from "./bot-multimodel.js";
import type { IrisBot } from "./bots-schedules.js";
import { readCostEntries } from "./cost-ledger.js";

export type QuietHoursConfig = {
  enabled: boolean;
  startHour: number;
  endHour: number;
};

export type BudgetConfig = {
  monthlyCapUsd: number;
  softThrottlePct: number;
  quietHours: QuietHoursConfig;
};

export type SavingsEntry = {
  at: number;
  model: string;
  actualUsd: number;
  baselineUsd: number;
  savedUsd: number;
};

const DEFAULT_BUDGET: BudgetConfig = {
  monthlyCapUsd: 25,
  softThrottlePct: 80,
  quietHours: { enabled: false, startHour: 23, endHour: 7 },
};

function irisFile(name: string): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

/** Read budget guardrails & quiet hours settings from ~/.iris/budget.json. */
export function readBudgetConfig(): BudgetConfig {
  const file = irisFile("budget.json");
  if (!existsSync(file)) return { ...DEFAULT_BUDGET, quietHours: { ...DEFAULT_BUDGET.quietHours } };
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<BudgetConfig>;
    return {
      monthlyCapUsd:
        typeof raw.monthlyCapUsd === "number" && raw.monthlyCapUsd >= 0
          ? raw.monthlyCapUsd
          : DEFAULT_BUDGET.monthlyCapUsd,
      softThrottlePct:
        typeof raw.softThrottlePct === "number" && raw.softThrottlePct > 0
          ? Math.min(100, raw.softThrottlePct)
          : DEFAULT_BUDGET.softThrottlePct,
      quietHours: {
        enabled: Boolean(raw.quietHours?.enabled),
        startHour: Number.isFinite(raw.quietHours?.startHour)
          ? Number(raw.quietHours!.startHour)
          : 23,
        endHour: Number.isFinite(raw.quietHours?.endHour) ? Number(raw.quietHours!.endHour) : 7,
      },
    };
  } catch {
    return { ...DEFAULT_BUDGET, quietHours: { ...DEFAULT_BUDGET.quietHours } };
  }
}

/** Save updated budget guardrails & quiet hours settings. */
export function saveBudgetConfig(patch: Partial<BudgetConfig>): BudgetConfig {
  const cur = readBudgetConfig();
  const next: BudgetConfig = {
    monthlyCapUsd: patch.monthlyCapUsd ?? cur.monthlyCapUsd,
    softThrottlePct: patch.softThrottlePct ?? cur.softThrottlePct,
    quietHours: patch.quietHours ? { ...cur.quietHours, ...patch.quietHours } : cur.quietHours,
  };
  writeFileSync(irisFile("budget.json"), JSON.stringify(next, null, 2), "utf8");
  return next;
}

/** True when monthly spend has reached softThrottlePct% of monthlyCapUsd (auto-switches to fast/savings models). */
export function shouldSoftThrottle(spentUsd: number, cfg = readBudgetConfig()): boolean {
  if (!cfg.monthlyCapUsd || cfg.monthlyCapUsd <= 0) return false;
  return (spentUsd / cfg.monthlyCapUsd) * 100 >= cfg.softThrottlePct;
}

/** Record one turn's actual cost vs a $25/M frontier baseline so Iris can show cumulative routing savings. */
export function recordRoutingSavings(
  model: string,
  actualUsd: number,
  outputTokens: number,
): number {
  const baselineUsd = Math.max(actualUsd, (Math.max(100, outputTokens) / 1_000_000) * 25);
  const savedUsd = Math.max(0, Math.round((baselineUsd - actualUsd) * 10000) / 10000);
  const file = irisFile("savings-log.json");
  let list: SavingsEntry[] = [];
  if (existsSync(file)) {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
      if (Array.isArray(raw)) list = raw as SavingsEntry[];
    } catch {
      /* ignore */
    }
  }
  list.push({ at: Date.now(), model, actualUsd, baselineUsd, savedUsd });
  writeFileSync(file, JSON.stringify(list.slice(-200), null, 2), "utf8");
  return savedUsd;
}

/** Summarize monthly spend, throttle state, and 30-day smart-routing savings. */
export function getBudgetSummary(spentUsd: number): {
  config: BudgetConfig;
  spentUsd: number;
  pctUsed: number;
  throttled: boolean;
  savedUsd30d: number;
  turns30d: number;
} {
  const config = readBudgetConfig();
  const pctUsed =
    config.monthlyCapUsd > 0
      ? Math.min(100, Math.round((spentUsd / config.monthlyCapUsd) * 100))
      : 0;
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  let savedUsd30d = 0;
  let turns30d = 0;
  const file = irisFile("savings-log.json");
  if (existsSync(file)) {
    try {
      const list = JSON.parse(readFileSync(file, "utf8")) as SavingsEntry[];
      for (const e of list || []) {
        if (e.at >= cutoff) {
          savedUsd30d += Number(e.savedUsd) || 0;
          turns30d += 1;
        }
      }
    } catch {
      /* ignore */
    }
  }
  return {
    config,
    spentUsd: Math.round(spentUsd * 10000) / 10000,
    pctUsed,
    throttled: shouldSoftThrottle(spentUsd, config),
    savedUsd30d: Math.round(savedUsd30d * 100) / 100,
    turns30d,
  };
}

export type BotSpendCapCheck =
  | { allowed: true; spentUsd: number; capUsd: number | null; remainingUsd: number | null }
  | {
      allowed: false;
      spentUsd: number;
      capUsd: number;
      remainingUsd: 0;
      reason: string;
      reply: string;
    };

/** Sum one bot's spend in the current local calendar month from `cost-ledger.jsonl` (S87-01). */
export function botMonthlySpendFromLedger(
  botId: string,
  now: Date = new Date(),
  filePath?: string,
): number {
  const month = monthKey(now);
  let sum = 0;
  for (const e of readCostEntries(filePath)) {
    if (e.kind !== "bot" || e.targetId !== botId) continue;
    if (monthKey(new Date(e.ts || 0)) !== month) continue;
    sum += Math.max(0, Number(e.costUsd) || 0);
  }
  return Math.round(sum * 1_000_000) / 1_000_000;
}

/** Check a bot's monthly cap against ledger spend; refusal is a settled reply, not an error. */
export function checkBotSpendCap(
  bot: Pick<IrisBot, "id" | "name" | "monthlyCapUsd">,
  now: Date = new Date(),
  filePath?: string,
): BotSpendCapCheck {
  const spentUsd = botMonthlySpendFromLedger(bot.id, now, filePath);
  const cap =
    typeof bot.monthlyCapUsd === "number" &&
    Number.isFinite(bot.monthlyCapUsd) &&
    bot.monthlyCapUsd > 0
      ? bot.monthlyCapUsd
      : null;
  if (cap === null) return { allowed: true, spentUsd, capUsd: null, remainingUsd: null };
  if (spentUsd >= cap) {
    const label = bot.name || bot.id;
    const reason = `${label} reached its $${cap.toFixed(2)} monthly spend cap ($${spentUsd.toFixed(2)} spent).`;
    return {
      allowed: false,
      spentUsd,
      capUsd: cap,
      remainingUsd: 0,
      reason,
      reply: `Held by budget: ${reason} Raise the cap on the bot card to continue.`,
    };
  }
  const remainingUsd = Math.round((cap - spentUsd) * 1_000_000) / 1_000_000;
  return { allowed: true, spentUsd, capUsd: cap, remainingUsd };
}
