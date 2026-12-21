import { listBotWorkspaceAndDocs } from "./bot-files.js";
import { IDENTITY_DOC_NAMES, listTypedMemory, readIdentityDoc } from "./bot-identity.js";
import { listBotKb } from "./bot-kb.js";
import { listBotMemoryLines } from "./bot-memory.js";
import { readBotThread } from "./bot-threads.js";

export interface GlobalSearchHit {
  kind: "thread" | "kb" | "memory" | "typed_memory" | "file" | "identity";
  botId?: string;
  title: string;
  snippet: string;
  score: number;
  at?: number;
}

function scoreMatch(text: string, terms: string[]): number {
  const hay = text.toLowerCase();
  let score = 0;
  for (const t of terms) {
    if (!hay.includes(t)) return 0;
    const exact = hay.split(t).length - 1;
    score += Math.min(5, exact);
  }
  return score;
}

function snippetAround(text: string, term: string): string {
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  const start = Math.max(0, idx - 50);
  const end = Math.min(text.length, (idx >= 0 ? idx : 0) + 120);
  return text.slice(start, end).replace(/\s+/g, " ").trim();
}

/** Unified full-text search across bot threads, KB, memory, typed memory, workspace files, and identity docs (B-037). */
export function globalSearchBots(
  bots: Array<{ id: string; name: string }>,
  query: string,
  limit = 40,
): GlobalSearchHit[] {
  const terms = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!terms.length) return [];
  const hits: GlobalSearchHit[] = [];

  for (const docName of IDENTITY_DOC_NAMES) {
    const content = readIdentityDoc(docName);
    const s = scoreMatch(content, terms);
    if (s > 0) {
      hits.push({
        kind: "identity",
        title: docName,
        snippet: snippetAround(content, terms[0]!),
        score: s + 1,
      });
    }
  }

  for (const bot of bots) {
    let threadHits = 0;
    const entries = readBotThread(bot.id, 500);
    for (let i = entries.length - 1; i >= 0 && threadHits < 3; i -= 1) {
      const e = entries[i]!;
      const s = scoreMatch(String(e.text || ""), terms);
      if (s > 0) {
        threadHits += 1;
        hits.push({
          kind: "thread",
          botId: bot.id,
          title: `${bot.name} (${e.role})`,
          snippet: snippetAround(String(e.text || ""), terms[0]!),
          score: s,
          ...(typeof e.at === "number" ? { at: e.at } : {}),
        });
      }
    }

    for (const k of listBotKb(bot.id)) {
      const s = scoreMatch(`${k.title}\n${k.text}`, terms);
      if (s > 0) {
        hits.push({
          kind: "kb",
          botId: bot.id,
          title: `${bot.name} · KB: ${k.title}`,
          snippet: snippetAround(k.text, terms[0]!),
          score: s + 0.5,
          at: k.at,
        });
      }
    }

    for (const line of listBotMemoryLines(bot.id)) {
      const s = scoreMatch(line, terms);
      if (s > 0) {
        hits.push({
          kind: "memory",
          botId: bot.id,
          title: `${bot.name} · Memory`,
          snippet: snippetAround(line, terms[0]!),
          score: s + 0.4,
        });
      }
    }

    for (const tm of listTypedMemory(bot.id)) {
      const s = scoreMatch(tm.text, terms);
      if (s > 0) {
        hits.push({
          kind: "typed_memory",
          botId: bot.id,
          title: `${bot.name} · ${tm.tier}`,
          snippet: snippetAround(tm.text, terms[0]!),
          score: s + tm.confidence,
          at: tm.createdAt,
        });
      }
    }

    for (const f of listBotWorkspaceAndDocs(bot.id)) {
      const s = scoreMatch(`${f.name} ${f.relPath}`, terms);
      if (s > 0) {
        hits.push({
          kind: "file",
          botId: bot.id,
          title: `${bot.name} · File: ${f.name}`,
          snippet: f.relPath,
          score: s + 0.3,
          at: f.updatedAt,
        });
      }
    }
  }

  return hits
    .sort((a, b) => b.score - a.score || (b.at ?? 0) - (a.at ?? 0))
    .slice(0, Math.max(1, Math.min(100, limit)));
}
