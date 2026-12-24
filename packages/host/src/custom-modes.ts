import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonArray, readStateFile } from "./state-file.js";

export type CustomMode = {
  id: string;
  name: string;
  systemPrompt: string;
  allowedTools: string[];
  updatedAt: number;
};

function modesPath(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"));
  mkdirSync(dir, { recursive: true });
  return join(dir, "modes.json");
}

export function listCustomModes(): CustomMode[] {
  // Rule R-02: an unreadable list is kept aside, never treated as empty and written over.
  return readStateFile<CustomMode[]>(modesPath(), [], jsonArray);
}

/** Rule R-06: instructions over the 4,000-character limit are refused with the reason, never cut silently. */
function refuseOverLimit(text: string): string {
  if (text.length > 4000) {
    throw new Error(
      `Mode instructions: ${text.length.toLocaleString("en-US")} characters. The limit is 4,000. Shorten them and save again.`,
    );
  }
  return text;
}

export function saveCustomMode(input: {
  id?: string;
  name: string;
  systemPrompt: string;
  allowedTools: string[];
}): CustomMode[] {
  const modes = listCustomModes();
  const id = input.id || `mode-${Date.now().toString(36)}`;
  const next: CustomMode = {
    id,
    name: String(input.name || "Custom Mode")
      .trim()
      .slice(0, 60),
    systemPrompt: refuseOverLimit(String(input.systemPrompt || "").trim()),
    allowedTools: Array.isArray(input.allowedTools) ? input.allowedTools.map(String) : [],
    updatedAt: Date.now(),
  };
  const idx = modes.findIndex((m) => m.id === id);
  if (idx >= 0) modes[idx] = next;
  else modes.push(next);
  writeFileSync(modesPath(), JSON.stringify(modes, null, 2), "utf8");
  return modes;
}

export function deleteCustomMode(id: string): CustomMode[] {
  const next = listCustomModes().filter((m) => m.id !== id);
  writeFileSync(modesPath(), JSON.stringify(next, null, 2), "utf8");
  return next;
}
