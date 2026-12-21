import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";

export type BotGroup = { id: string; name: string; botIds: string[]; createdAt: number };
export type GroupMessage = { ts: number; sender: string; role: "user" | "bot"; text: string };
export type RoutineSuggestion = { botId: string; title: string; cron: string; prompt: string };

function irisDir(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Phase 5: marks one bot as the starred Primary Bot (and clears primary on others). */
export function setPrimaryBot(botId: string): IrisBot | null {
  const bots = listBots();
  const target = bots.find((b) => b.id === botId);
  if (!target) return null;
  for (const b of bots) {
    saveBot({ ...b, primary: b.id === botId });
  }
  return listBots().find((b) => b.id === botId) ?? null;
}

/** Suggests a routine when a bot receives repeated prompts; never auto-creates a schedule. */
export function suggestRoutineFromHistory(
  botId: string,
  recentPrompts: string[],
): RoutineSuggestion | null {
  const counts = new Map<string, { raw: string; count: number }>();
  for (const p of recentPrompts) {
    const clean = p.trim();
    if (clean.length < 8) continue;
    const key = clean
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .replace(/\s+/g, " ");
    const prev = counts.get(key);
    counts.set(key, { raw: prev?.raw ?? clean, count: (prev?.count ?? 0) + 1 });
  }
  const hit = [...counts.values()].find((v) => v.count >= 2);
  if (!hit) return null;
  return {
    botId,
    title: `Scheduled: ${hit.raw.slice(0, 40)}`,
    cron: "0 8 * * *",
    prompt: hit.raw,
  };
}

export function listBotGroups(): BotGroup[] {
  const raw = safeReadJson<unknown>(join(irisDir(), "bot-groups.json"), []);
  return Array.isArray(raw) ? (raw as BotGroup[]) : [];
}

export function saveBotGroup(name: string, botIds: string[], id?: string): BotGroup {
  const groups = listBotGroups();
  const cleanIds = [...new Set(botIds.filter(Boolean))];
  const item: BotGroup = {
    id: id || randomBytes(4).toString("hex"),
    name: name.trim().slice(0, 60),
    botIds: cleanIds,
    createdAt: Date.now(),
  };
  const idx = groups.findIndex((g) => g.id === item.id);
  if (idx >= 0) groups[idx] = item;
  else groups.push(item);
  atomicWriteJson(join(irisDir(), "bot-groups.json"), groups);
  return item;
}

export function appendGroupMessage(groupId: string, msg: Omit<GroupMessage, "ts">): GroupMessage {
  const dir = join(irisDir(), "bot-group-threads");
  mkdirSync(dir, { recursive: true });
  const entry: GroupMessage = { ts: Date.now(), ...msg };
  appendFileSync(
    join(dir, `${groupId.replace(/[^A-Za-z0-9_-]/g, "_")}.jsonl`),
    `${JSON.stringify(entry)}\n`,
    "utf8",
  );
  return entry;
}

export function readGroupMessages(groupId: string): GroupMessage[] {
  const file = join(
    irisDir(),
    "bot-group-threads",
    `${groupId.replace(/[^A-Za-z0-9_-]/g, "_")}.jsonl`,
  );
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as GroupMessage;
      } catch {
        return null;
      }
    })
    .filter((m): m is GroupMessage => m !== null);
}

/** Portable JSON bot templates under ~/.iris/bot-templates/. */
export function listFileTemplates(): Array<{
  name: string;
  systemPrompt: string;
  mode: "chat" | "repo";
}> {
  const dir = join(irisDir(), "bot-templates");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) =>
      safeReadJson<{
        name: string;
        systemPrompt: string;
        mode: "chat" | "repo";
      } | null>(join(dir, f), null),
    )
    .filter(
      (
        t,
      ): t is {
        name: string;
        systemPrompt: string;
        mode: "chat" | "repo";
      } => t !== null && typeof t.name === "string",
    );
}

export function saveFileTemplate(
  slug: string,
  tpl: { name: string; systemPrompt: string; mode?: "chat" | "repo" },
): string {
  const dir = join(irisDir(), "bot-templates");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${slug.replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
  atomicWriteJson(file, {
    name: tpl.name,
    systemPrompt: tpl.systemPrompt,
    mode: tpl.mode === "repo" ? "repo" : "chat",
  });
  return file;
}
