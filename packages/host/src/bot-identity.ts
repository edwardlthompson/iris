import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonArray, readStateFile } from "./state-file.js";

export type IdentityDocName = "SOUL.md" | "USER.md" | "IDENTITY.md" | "DREAMS.md";
export const IDENTITY_DOC_NAMES: readonly IdentityDocName[] = [
  "SOUL.md",
  "USER.md",
  "IDENTITY.md",
  "DREAMS.md",
];

function identityDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "identity");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Read an editable OpenClaw/Hermes-style identity document (B-003). */
export function readIdentityDoc(name: IdentityDocName): string {
  // Rule R-02: a document that cannot be read is kept aside, so a save from an empty editor cannot erase it.
  return readStateFile(join(identityDir(), name), "", (text) => text);
}

export function writeIdentityDoc(name: IdentityDocName, content: string): string {
  const clean = String(content || "").slice(0, 32_000);
  writeFileSync(join(identityDir(), name), clean, "utf8");
  return clean;
}

/** Consolidate raw bot memory lines into a deduplicated DREAMS.md reflection digest (B-003). */
export function consolidateDreamsDigest(lines: string[], now = new Date()): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of lines) {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(`- ${clean}`);
  }
  const body = `# DREAMS.md — Consolidated Memory (${now.toISOString().slice(0, 10)})\n\n${kept.slice(-80).join("\n")}\n`;
  writeIdentityDoc("DREAMS.md", body);
  return body;
}

export type MemoryTier = "episodic" | "semantic" | "procedural";

export interface TypedMemoryEntry {
  id: string;
  tier: MemoryTier;
  text: string;
  source: string;
  confidence: number;
  createdAt: number;
  expiresAt?: number | undefined;
}

function typedMemFile(botId: string): string {
  const safe = String(botId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "typed-memory");
  mkdirSync(dir, { recursive: true });
  return join(dir, `${safe}.json`);
}

/** Store a typed memory entry with provenance, confidence, dedup, and optional TTL (B-004). */
export function addTypedMemory(
  botId: string,
  entry: Omit<TypedMemoryEntry, "id" | "createdAt">,
): TypedMemoryEntry[] {
  const list = listTypedMemory(botId).filter(
    (e) => e.text.toLowerCase() !== entry.text.trim().toLowerCase(),
  );
  list.push({
    ...entry,
    id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: entry.text.trim().slice(0, 800),
    confidence: Math.max(0, Math.min(1, entry.confidence)),
    createdAt: Date.now(),
  });
  const trimmed = list.slice(-200);
  writeFileSync(typedMemFile(botId), JSON.stringify(trimmed, null, 2), "utf8");
  return trimmed;
}

/** Return non-expired typed memory entries sorted by confidence & recency (B-004). */
export function listTypedMemory(botId: string, now = Date.now()): TypedMemoryEntry[] {
  // Rule R-02: addTypedMemory writes this list back, so an unreadable list must be kept aside, not read as empty.
  const rows = readStateFile(typedMemFile(botId), [] as TypedMemoryEntry[], (text) =>
    jsonArray<TypedMemoryEntry>(text),
  );
  return rows
    .filter((r) => !r.expiresAt || r.expiresAt > now)
    .sort((a, b) => b.confidence - a.confidence || b.createdAt - a.createdAt);
}
