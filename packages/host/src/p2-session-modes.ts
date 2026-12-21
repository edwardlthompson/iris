import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface CustomCodeMode {
  id: string;
  name: string;
  systemPrompt: string;
  allowedTools: string[];
}

export interface SharedSession {
  token: string;
  chatId: string;
  title: string;
  items: unknown[];
  createdAt: number;
}

const sharedSessions = new Map<string, SharedSession>();

/** Create a shareable read-only session snapshot for live multi-device sync. */
export function createSharedSession(
  chatId: string,
  title: string,
  items: unknown[],
): SharedSession {
  const token = randomUUID().slice(0, 10);
  const snap: SharedSession = { token, chatId, title, items, createdAt: Date.now() };
  sharedSessions.set(token, snap);
  if (sharedSessions.size > 50) {
    const first = sharedSessions.keys().next().value;
    if (first) sharedSessions.delete(first);
  }
  return snap;
}

export function getSharedSession(token: string): SharedSession | undefined {
  return sharedSessions.get(token);
}

function modesFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "custom-modes.json");
}

export function listCustomModes(): CustomCodeMode[] {
  const f = modesFile();
  if (!existsSync(f)) return [];
  try {
    return JSON.parse(readFileSync(f, "utf8")) as CustomCodeMode[];
  } catch {
    return [];
  }
}

export function saveCustomMode(mode: CustomCodeMode): CustomCodeMode[] {
  const list = listCustomModes().filter((m) => m.id !== mode.id);
  list.push(mode);
  writeFileSync(modesFile(), JSON.stringify(list, null, 2), "utf8");
  return list;
}

export function deleteCustomMode(id: string): CustomCodeMode[] {
  const list = listCustomModes().filter((m) => m.id !== id);
  writeFileSync(modesFile(), JSON.stringify(list, null, 2), "utf8");
  return list;
}
