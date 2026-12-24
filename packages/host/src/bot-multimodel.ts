import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { IrisBot } from "./bots-schedules.js";
import { jsonObject, readStateFile } from "./state-file.js";

function spendFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "bot-spend.json");
}

/** The month a bot's spend cap runs over: YYYY-MM in local time, so the cap resets on the user's first of the month. */
export function monthKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function readSpendMap(): Record<string, Record<string, number>> {
  // Rule R-02: recordBotSpend writes this map back, so an unreadable map is kept aside, never read as empty.
  return readStateFile(spendFile(), {} as Record<string, Record<string, number>>, (text) =>
    jsonObject<Record<string, Record<string, number>>>(text),
  );
}

/** 7.1 Filters available model IDs to local-only runtimes (Ollama / LM Studio / local). */
export function filterLocalModels(avail: string[]): string[] {
  return avail.filter((id) => /^(?:pool:)?(?:ollama|lm_studio|lmstudio|local)[/:]/i.test(id));
}

/** 7.3 Picks an alternate model from a different provider/family than `currentModel`. */
export function pickAlternateModel(currentModel: string, candidates: string[]): string | null {
  const fam = (m: string) =>
    m
      .replace(/^pool:/, "")
      .replace(/^venice\//, "")
      .split(/[-/:]/)[0]
      ?.toLowerCase() || "";
  const curFam = fam(currentModel);
  return (
    candidates.find((c) => fam(c) && fam(c) !== curFam) ??
    candidates.find((c) => c !== currentModel) ??
    null
  );
}

/** 7.4 Records and checks monthly spend per bot. */
export function recordBotSpend(botId: string, usd: number): number {
  if (!Number.isFinite(usd) || usd <= 0) return botSpendThisMonth(botId);
  const map = readSpendMap();
  const m = monthKey();
  map[m] = map[m] || {};
  map[m][botId] = Number(((map[m][botId] || 0) + usd).toFixed(6));
  writeFileSync(spendFile(), JSON.stringify(map, null, 2), "utf8");
  return map[m][botId];
}

export function botSpendThisMonth(botId: string): number {
  const map = readSpendMap();
  return map[monthKey()]?.[botId] || 0;
}

export function isBotOverCap(bot: Pick<IrisBot, "id" | "monthlyCapUsd">): boolean {
  if (typeof bot.monthlyCapUsd !== "number" || bot.monthlyCapUsd <= 0) return false;
  return botSpendThisMonth(bot.id) >= bot.monthlyCapUsd;
}

/** 7.5 Chooses a cross-family reviewer model for peer critique. */
export function pickCrossFamilyReviewer(authorModel: string, avail: string[]): string | null {
  return pickAlternateModel(authorModel, avail);
}

/** 7.2 Bake-off: runs the same prompt across multiple models in parallel. */
export async function runModelBakeoff(
  prompt: string,
  models: string[],
  runner: (model: string, prompt: string) => Promise<{ text: string; costUsd?: number }>,
): Promise<Array<{ model: string; text: string; costUsd: number; ms: number; ok: boolean }>> {
  return Promise.all(
    models.slice(0, 3).map(async (model) => {
      const start = Date.now();
      try {
        const res = await runner(model, prompt);
        return {
          model,
          text: res.text,
          costUsd: res.costUsd ?? 0,
          ms: Date.now() - start,
          ok: true,
        };
      } catch (err) {
        return {
          model,
          text: err instanceof Error ? err.message : String(err),
          costUsd: 0,
          ms: Date.now() - start,
          ok: false,
        };
      }
    }),
  );
}

/** 7.6 Cheap screen then strong write: distills prompt/context cheaply before final generation. */
export async function screenThenWrite(
  prompt: string,
  screenModel: string,
  writeModel: string,
  runner: (model: string, prompt: string) => Promise<{ text: string; costUsd?: number }>,
): Promise<{ brief: string; final: string; totalCostUsd: number }> {
  const screen = await runner(
    screenModel,
    `Extract the key requirements, constraints, and facts needed to answer concisely:\n\n${prompt}`,
  );
  const writer = await runner(
    writeModel,
    `Using this brief:\n${screen.text}\n\nRespond thoroughly to:\n${prompt}`,
  );
  return {
    brief: screen.text,
    final: writer.text,
    totalCostUsd: (screen.costUsd ?? 0) + (writer.costUsd ?? 0),
  };
}
