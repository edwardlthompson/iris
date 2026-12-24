import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonArray, readStateFile } from "./state-file.js";

export interface BotProjectWorkspace {
  id: string;
  name: string;
  instructions: string;
  botIds: string[];
  kbNamespace: string;
  createdAt: number;
  updatedAt: number;
}

function projectsFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "bot-projects.json");
}

/** List true Project/Folder workspaces with shared instructions and KB namespaces (B-007). */
export function listBotProjects(): BotProjectWorkspace[] {
  // Rule R-02: saveBotProject writes this list back, so an unreadable list is kept aside, never read as empty.
  return readStateFile(projectsFile(), [] as BotProjectWorkspace[], (text) =>
    jsonArray<BotProjectWorkspace>(text),
  );
}

export function saveBotProject(input: {
  id?: string | undefined;
  name: string;
  instructions?: string | undefined;
  botIds?: string[] | undefined;
}): BotProjectWorkspace[] {
  const list = listBotProjects();
  const id = input.id || `proj-${Date.now().toString(36)}`;
  const idx = list.findIndex((p) => p.id === id);
  const prev = idx >= 0 ? list[idx] : undefined;
  const now = Date.now();
  const rec: BotProjectWorkspace = {
    id,
    name: String(input.name || prev?.name || "Project")
      .trim()
      .slice(0, 60),
    instructions: String(input.instructions ?? prev?.instructions ?? "").slice(0, 8000),
    botIds: Array.isArray(input.botIds) ? input.botIds.map(String) : (prev?.botIds ?? []),
    kbNamespace: prev?.kbNamespace || `project:${id}`,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  if (idx >= 0) list[idx] = rec;
  else list.push(rec);
  writeFileSync(projectsFile(), JSON.stringify(list, null, 2), "utf8");
  return list;
}
