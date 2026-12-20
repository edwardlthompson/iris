import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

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
  const file = modesPath();
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
    systemPrompt: String(input.systemPrompt || "").slice(0, 4000),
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
