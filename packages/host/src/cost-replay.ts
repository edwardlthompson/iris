import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SavingsEntry } from "./budget-guard.js";

export type ReplaySample = {
  inputTokens: number;
  outputTokens: number;
  actualUsd?: number;
  tier?: "savings" | "balanced" | "performance" | "max";
};

export type CostReplayReport = {
  turns: number;
  maxUsd: number;
  ladderUsd: number;
  savedUsd: number;
  savedPct: number;
  streakDays: number;
  sources: { irisTurns: number; savingsEntries: number };
};

const TIER_RATES = {
  savings: { inPerM: 0.25, outPerM: 1.25 },
  balanced: { inPerM: 1.0, outPerM: 5.0 },
  performance: { inPerM: 3.0, outPerM: 15.0 },
  max: { inPerM: 5.0, outPerM: 25.0 },
} as const;

const round4 = (n: number) => Math.round(Math.max(0, n) * 10_000) / 10_000;

function irisDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

function readSavingsEntries(): SavingsEntry[] {
  const file = join(irisDir(), "savings-log.json");
  if (!existsSync(file)) return [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(raw) ? (raw as SavingsEntry[]) : [];
  } catch {
    return [];
  }
}

function readIrisChatSamples(): ReplaySample[] {
  const file = join(irisDir(), "chat-log.jsonl");
  if (!existsSync(file)) return [];
  try {
    const lines = readFileSync(file, "utf8").trim().split(/\r?\n/).filter(Boolean);
    const out: ReplaySample[] = [];
    for (const line of lines.slice(-150)) {
      try {
        const row = JSON.parse(line) as { role?: string; text?: string; effort?: string };
        if (row.role !== "assistant" || !row.text) continue;
        const estOut = Math.max(80, Math.round(row.text.length / 4));
        const tier =
          row.effort === "low" || row.effort === "savings"
            ? "savings"
            : row.effort === "max" || row.effort === "xhigh"
              ? "max"
              : row.effort === "high" || row.effort === "performance"
                ? "performance"
                : "balanced";
        out.push({ inputTokens: estOut * 4, outputTokens: estOut, tier });
      } catch {
        /* ignore malformed row */
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Compute consecutive days with smart-routing savings recorded. Pure on timestamps. */
export function computeSavingsStreak(timestamps: readonly number[], now = Date.now()): number {
  const daySet = new Set(
    timestamps.filter((t) => Number.isFinite(t) && t > 0).map((t) => Math.floor(t / 86_400_000)),
  );
  const today = Math.floor(now / 86_400_000);
  let cur = daySet.has(today) ? today : daySet.has(today - 1) ? today - 1 : -1;
  if (cur < 0) return 0;
  let streak = 0;
  while (daySet.has(cur)) {
    streak += 1;
    cur -= 1;
  }
  return streak;
}

/** Replay local Iris and CLI turn history to show ladder savings vs always running Max models. */
export function runCostReplay(): CostReplayReport {
  const entries = readSavingsEntries();
  const chatSamples = readIrisChatSamples();
  const samples: ReplaySample[] = entries.length
    ? entries.map((e) => ({
        inputTokens: 1200,
        outputTokens: Math.max(100, Math.round((e.baselineUsd / 25) * 1_000_000)),
        actualUsd: e.actualUsd,
        tier: "balanced",
      }))
    : chatSamples;
  let maxUsd = 0;
  let ladderUsd = 0;
  for (const s of samples) {
    const mCost = (s.inputTokens / 1_000_000) * 5 + (s.outputTokens / 1_000_000) * 25;
    const rate = TIER_RATES[s.tier ?? "balanced"];
    const lCost =
      typeof s.actualUsd === "number"
        ? s.actualUsd
        : (s.inputTokens / 1_000_000) * rate.inPerM + (s.outputTokens / 1_000_000) * rate.outPerM;
    maxUsd += Math.max(mCost, lCost);
    ladderUsd += lCost;
  }
  const saved = Math.max(0, maxUsd - ladderUsd);
  return {
    turns: samples.length,
    maxUsd: round4(maxUsd),
    ladderUsd: round4(ladderUsd),
    savedUsd: round4(saved),
    savedPct: maxUsd > 0 ? Math.min(99, Math.round((saved / maxUsd) * 100)) : 0,
    streakDays: computeSavingsStreak(entries.map((e) => e.at)),
    sources: { irisTurns: chatSamples.length, savingsEntries: entries.length },
  };
}
