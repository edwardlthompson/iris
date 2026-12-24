import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { QuietHoursConfig } from "./budget-guard.js";
import { jsonArray, readStateFile } from "./state-file.js";

export type DigestItem = {
  botId: string;
  name: string;
  summary: string;
  ok: boolean;
  at: number;
};

function digestFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "morning-digest.json");
}

/** True when `date` falls inside the configured quiet-hours window (supports overnight wrap like 23 -> 7). */
export function isQuietHours(cfg: QuietHoursConfig, date = new Date()): boolean {
  if (!cfg.enabled) return false;
  const h = date.getHours();
  if (cfg.startHour === cfg.endHour) return false;
  if (cfg.startHour < cfg.endHour) return h >= cfg.startHour && h < cfg.endHour;
  return h >= cfg.startHour || h < cfg.endHour;
}

export function readDigestQueue(): DigestItem[] {
  // Rule R-02: the queue is written back trimmed, so an unreadable queue is kept aside, never read as empty.
  return readStateFile(digestFile(), [] as DigestItem[], (text) => jsonArray<DigestItem>(text));
}

/** Queue an overnight scheduled briefing for the Morning Digest instead of firing a middle-of-the-night alert. */
export function queueDigestItem(item: Omit<DigestItem, "at"> & { at?: number }): DigestItem[] {
  const list = readDigestQueue();
  list.push({ ...item, at: item.at ?? Date.now() });
  const trimmed = list.slice(-30);
  writeFileSync(digestFile(), JSON.stringify(trimmed, null, 2), "utf8");
  return trimmed;
}

/** Clear and return all queued overnight digest items formatted as one Morning Digest summary. */
export function flushMorningDigest(): { count: number; text: string; items: DigestItem[] } {
  const items = readDigestQueue();
  if (!items.length) return { count: 0, text: "", items: [] };
  writeFileSync(digestFile(), "[]", "utf8");
  const lines = items.map(
    (it) =>
      `- **${it.name}**${it.ok ? "" : " (failed)"}: ${it.summary.replace(/\s+/g, " ").slice(0, 160)}`,
  );
  return {
    count: items.length,
    text: `Morning Digest (${items.length} overnight run${items.length === 1 ? "" : "s"}):\n${lines.join("\n")}`,
    items,
  };
}
