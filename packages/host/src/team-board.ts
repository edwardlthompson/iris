import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type TeamTask = {
  id: string;
  title: string;
  status: "open" | "claimed" | "done";
  owner?: string;
  createdAt: number;
  updatedAt: number;
};

function boardPath(repoRoot: string): string {
  const dir = join(repoRoot, ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "team-board.json");
}

export function listTeamTasks(repoRoot: string): TeamTask[] {
  const file = boardPath(repoRoot);
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBoard(repoRoot: string, tasks: TeamTask[]): TeamTask[] {
  writeFileSync(boardPath(repoRoot), JSON.stringify(tasks, null, 2), "utf8");
  return tasks;
}

export function addTeamTask(repoRoot: string, title: string): TeamTask[] {
  const clean = String(title || "")
    .trim()
    .slice(0, 200);
  if (!clean) return listTeamTasks(repoRoot);
  const tasks = listTeamTasks(repoRoot);
  const now = Date.now();
  tasks.push({
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: clean,
    status: "open",
    createdAt: now,
    updatedAt: now,
  });
  return saveBoard(repoRoot, tasks);
}

/** First claim wins: only an open task can be claimed. */
export function claimTeamTask(
  repoRoot: string,
  id: string,
  owner: string,
): { ok: boolean; tasks: TeamTask[] } {
  const tasks = listTeamTasks(repoRoot);
  const task = tasks.find((t) => t.id === id);
  if (!task || task.status !== "open") return { ok: false, tasks };
  task.status = "claimed";
  task.owner = String(owner || "worker").slice(0, 60);
  task.updatedAt = Date.now();
  return { ok: true, tasks: saveBoard(repoRoot, tasks) };
}

export function completeTeamTask(repoRoot: string, id: string): TeamTask[] {
  const tasks = listTeamTasks(repoRoot);
  const task = tasks.find((t) => t.id === id);
  if (task) {
    task.status = "done";
    task.updatedAt = Date.now();
    saveBoard(repoRoot, tasks);
  }
  return tasks;
}
