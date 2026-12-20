import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { loadPoolSessions, persistPoolSessions, type SavedPoolMessage } from "./pool-context.js";

export interface ImportedSessionSummary {
  id: string;
  source: "claude-code" | "chatgpt" | "json" | "unknown";
  title: string;
  messageCount: number;
  messages: SavedPoolMessage[];
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part)
          return String((part as { text?: unknown }).text || "");
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  if (content && typeof content === "object" && "parts" in content) {
    return textFromContent((content as { parts?: unknown }).parts);
  }
  return "";
}

/**
 * Parses an external chat export (Claude Code .jsonl, ChatGPT conversations.json, or generic
 * `{ messages: [{ role, content }] }` / `{ turns: [...] }`) into Iris pool-session messages.
 */
export function parseExternalChatSession(
  raw: string,
  titleHint = "Imported chat",
): ImportedSessionSummary[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // 1. Try JSON first (ChatGPT export array or single session object)
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const results: ImportedSessionSummary[] = [];

    for (let idx = 0; idx < list.length; idx++) {
      const item = list[idx] as Record<string, unknown> | null;
      if (!item || typeof item !== "object") continue;

      // ChatGPT conversations.json mapping graph
      if (item.mapping && typeof item.mapping === "object") {
        const msgs: SavedPoolMessage[] = [];
        for (const node of Object.values(item.mapping as Record<string, Record<string, unknown>>)) {
          const m = node?.message as Record<string, unknown> | undefined;
          const author = (m?.author as Record<string, unknown> | undefined)?.role;
          if (author !== "user" && author !== "assistant") continue;
          const txt = textFromContent(m?.content);
          if (txt.trim()) msgs.push({ role: author, content: txt.trim() });
        }
        if (msgs.length) {
          results.push({
            id: `import-chatgpt-${Date.now()}-${idx}`,
            source: "chatgpt",
            title: String(item.title || `${titleHint} #${idx + 1}`),
            messageCount: msgs.length,
            messages: msgs,
          });
        }
        continue;
      }

      // Generic { messages: [...] }
      if (Array.isArray(item.messages)) {
        const msgs: SavedPoolMessage[] = [];
        for (const m of item.messages as Array<Record<string, unknown>>) {
          const role =
            m?.role === "assistant" || m?.role === "model"
              ? "assistant"
              : m?.role === "user"
                ? "user"
                : null;
          if (!role) continue;
          const txt = textFromContent(m.content ?? m.text);
          if (txt.trim()) msgs.push({ role, content: txt.trim() });
        }
        if (msgs.length) {
          results.push({
            id: `import-json-${Date.now()}-${idx}`,
            source: "json",
            title: String(item.title || item.name || titleHint),
            messageCount: msgs.length,
            messages: msgs,
          });
        }
      }
    }
    if (results.length) return results;
  } catch {
    // Fall through to JSONL parsing (Claude Code / Codex)
  }

  // 2. JSONL (Claude Code ~/.claude/projects/*/*.jsonl or similar line-delimited logs)
  const msgs: SavedPoolMessage[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    try {
      const obj = JSON.parse(l) as Record<string, unknown>;
      const inner = (obj.message && typeof obj.message === "object" ? obj.message : obj) as Record<
        string,
        unknown
      >;
      const rawRole = inner.role ?? obj.type;
      const role =
        rawRole === "assistant" || rawRole === "model"
          ? "assistant"
          : rawRole === "user"
            ? "user"
            : null;
      if (!role) continue;
      const txt = textFromContent(inner.content ?? inner.text ?? obj.text);
      if (txt.trim()) msgs.push({ role, content: txt.trim() });
    } catch {
      // ignore non-JSON line
    }
  }
  if (!msgs.length) return [];
  return [
    {
      id: `import-jsonl-${Date.now()}`,
      source: "claude-code",
      title: titleHint,
      messageCount: msgs.length,
      messages: msgs,
    },
  ];
}

/** Scans local Claude Code project JSONL files (up to 10 most recent) for one-click import. */
export function scanLocalChatSessions(
  limit = 10,
): Array<{ path: string; title: string; source: string }> {
  const found: Array<{ path: string; title: string; source: string }> = [];
  const claudeProjects = join(homedir(), ".claude", "projects");
  if (!existsSync(claudeProjects)) return found;
  try {
    for (const proj of readdirSync(claudeProjects, { withFileTypes: true })) {
      if (!proj.isDirectory()) continue;
      const dir = join(claudeProjects, proj.name);
      for (const f of readdirSync(dir)) {
        if (!f.endsWith(".jsonl")) continue;
        found.push({
          path: join(dir, f),
          title: `${proj.name}/${basename(f, ".jsonl")}`,
          source: "claude-code",
        });
        if (found.length >= limit) return found;
      }
    }
  } catch {
    // ignore fs errors
  }
  return found;
}

/** Parses `raw` (or reads `filePath`) and saves the imported session(s) into ~/.iris/pool-sessions.json. */
export function importChatSessionIntoPool(opts: {
  raw?: string;
  filePath?: string;
  title?: string;
}): {
  ok: boolean;
  imported: Array<{ id: string; title: string; messageCount: number; source: string }>;
  error?: string;
} {
  let raw = opts.raw || "";
  if (!raw && opts.filePath) {
    if (!existsSync(opts.filePath))
      return { ok: false, imported: [], error: `File not found: ${opts.filePath}` };
    raw = readFileSync(opts.filePath, "utf8");
  }
  const parsed = parseExternalChatSession(
    raw,
    opts.title || (opts.filePath ? basename(opts.filePath) : "Imported chat"),
  );
  if (!parsed.length)
    return { ok: false, imported: [], error: "No user/assistant messages found in import." };

  const sessions = loadPoolSessions();
  for (const s of parsed) {
    sessions.set(s.id, s.messages);
  }
  persistPoolSessions(sessions);
  return {
    ok: true,
    imported: parsed.map((s) => ({
      id: s.id,
      title: s.title,
      messageCount: s.messageCount,
      source: s.source,
    })),
  };
}
