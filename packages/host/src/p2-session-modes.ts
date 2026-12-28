import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { BUILTIN_CONTEXT_MODES } from "./context-modes.js";
import { jsonArray, readStateFile } from "./state-file.js";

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
  // Rule R-02: the saved modes are written back whole, so an unreadable list is kept aside, never read as empty.
  return readStateFile(modesFile(), [] as CustomCodeMode[], (text) =>
    jsonArray<CustomCodeMode>(text),
  );
}

/** Returns built-in `dev`/`research`/`review` modes merged with saved custom modes (INSP-03). */
export function listAllModes(): CustomCodeMode[] {
  const builtins: CustomCodeMode[] = Object.values(BUILTIN_CONTEXT_MODES).map((m) => ({
    id: m.id,
    name: m.label,
    systemPrompt: `${m.focus} ${m.rules.join(" ")}`,
    allowedTools: [...m.favoredTools],
  }));
  const custom = listCustomModes();
  const customIds = new Set(custom.map((c) => c.id));
  return [...builtins.filter((b) => !customIds.has(b.id)), ...custom];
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
