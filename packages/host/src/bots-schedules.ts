import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type IrisBot = {
  id: string;
  name: string;
  systemPrompt: string;
  model?: string | undefined;
  mode: "chat" | "repo";
  webSearch: boolean;
  createdAt: number;
};

export type IrisSchedule = {
  id: string;
  name: string;
  cron: string;
  prompt: string;
  botId?: string | undefined;
  model?: string | undefined;
  mode: "chat" | "repo";
  notifyOn: "always" | "error";
  enabled: boolean;
  lastRunAt?: number | undefined;
  lastStatus?: "ok" | "error" | undefined;
  lastSummary?: string | undefined;
};

function irisFile(name: string): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

function readJson<T>(name: string): T[] {
  const file = irisFile(name);
  if (!existsSync(file)) return [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(raw) ? (raw as T[]) : [];
  } catch {
    return [];
  }
}

function writeJson<T>(name: string, items: T[]): void {
  writeFileSync(irisFile(name), JSON.stringify(items, null, 2), "utf8");
}

const newId = () => randomBytes(4).toString("hex");

export const listBots = (): IrisBot[] => readJson<IrisBot>("bots.json");

export function saveBot(input: Partial<IrisBot> & { name: string; systemPrompt: string }): IrisBot {
  const bots = listBots();
  const existingIdx = input.id ? bots.findIndex((b) => b.id === input.id) : -1;
  const bot: IrisBot = {
    id: input.id || newId(),
    name: input.name.trim().slice(0, 60),
    systemPrompt: input.systemPrompt.trim().slice(0, 4000),
    model: input.model?.trim() || undefined,
    mode: input.mode === "repo" ? "repo" : "chat",
    webSearch: input.webSearch !== false,
    createdAt: existingIdx >= 0 ? bots[existingIdx]!.createdAt : Date.now(),
  };
  if (existingIdx >= 0) bots[existingIdx] = bot;
  else bots.push(bot);
  writeJson("bots.json", bots);
  return bot;
}

export function deleteBot(id: string): boolean {
  const bots = listBots();
  const next = bots.filter((b) => b.id !== id);
  if (next.length === bots.length) return false;
  writeJson("bots.json", next);
  return true;
}

export const listSchedules = (): IrisSchedule[] => readJson<IrisSchedule>("schedules.json");

export function saveSchedule(
  input: Partial<IrisSchedule> & { name: string; cron: string; prompt: string },
): IrisSchedule {
  const items = listSchedules();
  const idx = input.id ? items.findIndex((s) => s.id === input.id) : -1;
  const prev = idx >= 0 ? items[idx] : undefined;
  const sched: IrisSchedule = {
    id: input.id || newId(),
    name: input.name.trim().slice(0, 80),
    cron: input.cron.trim(),
    prompt: input.prompt.trim().slice(0, 4000),
    botId: input.botId || undefined,
    model: input.model?.trim() || undefined,
    mode: input.mode === "repo" ? "repo" : "chat",
    notifyOn: input.notifyOn === "error" ? "error" : "always",
    enabled: input.enabled !== false,
    lastRunAt: prev?.lastRunAt,
    lastStatus: prev?.lastStatus,
    lastSummary: prev?.lastSummary,
  };
  if (idx >= 0) items[idx] = sched;
  else items.push(sched);
  writeJson("schedules.json", items);
  return sched;
}

export function deleteSchedule(id: string): boolean {
  const items = listSchedules();
  const next = items.filter((s) => s.id !== id);
  if (next.length === items.length) return false;
  writeJson("schedules.json", next);
  return true;
}

export function recordScheduleRun(id: string, status: "ok" | "error", summary: string): void {
  const items = listSchedules();
  const hit = items.find((s) => s.id === id);
  if (!hit) return;
  hit.lastRunAt = Date.now();
  hit.lastStatus = status;
  hit.lastSummary = summary.slice(0, 400);
  writeJson("schedules.json", items);
}

function matchCronField(field: string, value: number): boolean {
  for (const part of field.split(",")) {
    const p = part.trim();
    if (p === "*") return true;
    const step = /^\*\/(\d+)$/.exec(p);
    if (step && Number(step[1]) > 0 && value % Number(step[1]) === 0) return true;
    const range = /^(\d+)-(\d+)$/.exec(p);
    if (range && value >= Number(range[1]) && value <= Number(range[2])) return true;
    if (/^\d+$/.test(p) && Number(p) === value) return true;
  }
  return false;
}

/** True when a standard 5-field cron expression (`min hour dom mon dow`) matches `date` (local time). */
export function cronMatchesDate(cron: string, date = new Date()): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  return (
    matchCronField(parts[0]!, date.getMinutes()) &&
    matchCronField(parts[1]!, date.getHours()) &&
    matchCronField(parts[2]!, date.getDate()) &&
    matchCronField(parts[3]!, date.getMonth() + 1) &&
    matchCronField(parts[4]!, date.getDay())
  );
}
