import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { lockedRepo } from "./workspace-lock.js";

function memoryPath(root = lockedRepo().path): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "repo-memory");
  mkdirSync(dir, { recursive: true });
  const key = createHash("sha1").update(resolve(root).toLowerCase()).digest("hex").slice(0, 12);
  return join(dir, `${key}.md`);
}

/** Read durable cross-agent memory notes saved for the locked repo. */
export function readRepoMemory(root = lockedRepo().path): string {
  const file = memoryPath(root);
  if (!existsSync(file)) return "";
  try {
    return readFileSync(file, "utf8").trim().slice(-4000);
  } catch {
    return "";
  }
}

/** Save a durable preference, convention, or gotcha for this repo (shared across Venice, Claude, Cursor, Antigravity). */
export function appendRepoMemory(note: string, root = lockedRepo().path): string {
  const clean = String(note || "").trim();
  if (!clean) return "Rejected: memory note cannot be empty.";
  const file = memoryPath(root);
  const existing = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const date = new Date().toISOString().slice(0, 10);
  const line = `- [${date}] ${clean.replace(/\r?\n+/g, " ").slice(0, 500)}`;
  const next = existing ? `${existing}\n${line}` : `# Iris Repo Memory\n\n${line}`;
  const trimmed = next.length > 6000 ? next.slice(-6000) : next;
  writeFileSync(file, `${trimmed}\n`, "utf8");
  return `Saved to repo memory: ${clean.slice(0, 140)}`;
}
