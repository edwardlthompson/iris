import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "../atomic-store.js";

export interface CommitmentItem {
  id: string;
  text: string;
  dueHint: string;
  done: boolean;
  createdAt: number;
}

const COMMIT_RE =
  /\b(i have a|i need to|remind me to|deadline|due (?:on|by)|meeting (?:on|at|next)|follow up (?:on|with)|don'?t forget to)\b[^.!?\n]{4,140}/gi;

function filePath(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "commitments.json");
}

export function listCommitments(): CommitmentItem[] {
  return safeReadJson<CommitmentItem[]>(filePath(), []);
}

/** Extract OpenClaw-style proactive commitments & deadlines from user chat messages (C-022). */
export function extractCommitments(text: string): CommitmentItem[] {
  const hits = String(text || "").match(COMMIT_RE) ?? [];
  if (!hits.length) return [];
  const items = listCommitments();
  const added: CommitmentItem[] = [];
  for (const raw of hits) {
    const clean = raw.replace(/\s+/g, " ").trim().slice(0, 160);
    if (items.some((x) => !x.done && x.text.toLowerCase() === clean.toLowerCase())) continue;
    const dueMatch =
      /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|\d{4}-\d{2}-\d{2})\b/i.exec(
        clean,
      );
    const entry: CommitmentItem = {
      id: `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      text: clean,
      dueHint: dueMatch?.[1] ?? "upcoming",
      done: false,
      createdAt: Date.now(),
    };
    items.unshift(entry);
    added.push(entry);
  }
  if (added.length) atomicWriteJson(filePath(), items.slice(0, 100));
  return added;
}

export function completeCommitment(id: string): CommitmentItem[] {
  const items = listCommitments().map((c) => (c.id === id ? { ...c, done: true } : c));
  atomicWriteJson(filePath(), items);
  return items;
}

export function formatPendingCommitmentsForHeartbeat(): string[] {
  return listCommitments()
    .filter((c) => !c.done)
    .slice(0, 5)
    .map((c) => `Follow up on commitment (${c.dueHint}): ${c.text}`);
}
