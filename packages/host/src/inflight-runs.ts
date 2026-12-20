import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { irisDir } from "./pool-context.js";

export interface InflightRunRecord {
  id: string;
  chatKey: string;
  repoPath: string;
  prompt: string;
  mode?: string;
  stepsCompleted: string[];
  updatedAt: string;
}

function filePath(): string {
  return join(irisDir(), "inflight-runs.json");
}

function readAll(): Record<string, InflightRunRecord> {
  const f = filePath();
  if (!existsSync(f)) return {};
  try {
    const raw = JSON.parse(readFileSync(f, "utf8")) as Record<string, InflightRunRecord>;
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, InflightRunRecord>): void {
  try {
    const dir = irisDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(filePath(), JSON.stringify(map, null, 2), "utf8");
  } catch {
    /* ignore */
  }
}

/** Save or update an in-flight coding run so it can be resumed if Iris quits mid-turn. */
export function saveInflightRun(run: InflightRunRecord): void {
  const all = readAll();
  all[run.id] = { ...run, updatedAt: new Date().toISOString() };
  writeAll(all);
}

/** Remove an in-flight run record once the turn finishes or is explicitly dismissed. */
export function clearInflightRun(id: string): void {
  const all = readAll();
  if (!(id in all)) return;
  delete all[id];
  writeAll(all);
}

/** List interrupted in-flight runs saved on disk. */
export function listInflightRuns(): InflightRunRecord[] {
  return Object.values(readAll()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
