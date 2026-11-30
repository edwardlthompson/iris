import type { ClaudeMessage } from "./runtime.js";
import { parseTokenUsage } from "./usage.js";

type Block = { type?: string; text?: unknown; id?: unknown; name?: unknown; input?: unknown };

/** Parse one NDJSON line from `claude -p --output-format stream-json --verbose`. */
export function parseStreamLine(line: string): ClaudeMessage[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return [];
  let d: {
    type?: string;
    subtype?: string;
    is_error?: boolean;
    result?: unknown;
    session_id?: unknown;
    usage?: unknown;
    message?: { content?: Block[] };
  };
  try {
    d = JSON.parse(trimmed) as typeof d;
  } catch {
    return [];
  }
  // The init line (and every result line) carries the session id, which `--resume` needs.
  if (d.type === "system" && d.subtype === "init" && typeof d.session_id === "string") {
    return [{ type: "session", sessionId: d.session_id }];
  }
  if (d.type === "assistant") {
    const out: ClaudeMessage[] = [];
    for (const block of d.message?.content ?? []) {
      if (block?.type === "text" && typeof block.text === "string" && block.text) {
        out.push({ type: "assistant", text: block.text });
      } else if (block?.type === "tool_use") {
        out.push({
          type: "tool_use",
          toolUseID: String(block.id ?? ""),
          name: String(block.name ?? ""),
          input: (block.input as Record<string, unknown>) ?? {},
        });
      }
    }
    return out;
  }
  if (d.type === "result") {
    const subtype = typeof d.subtype === "string" && d.subtype ? d.subtype : "success";
    const stopReason = d.is_error || subtype !== "success" ? `error:${subtype}` : "submitted";
    const text = typeof d.result === "string" ? d.result : undefined;
    const sessionId = typeof d.session_id === "string" ? d.session_id : undefined;
    const usage = parseTokenUsage(d.usage);
    return [
      ...(sessionId ? [{ type: "session" as const, sessionId }] : []),
      {
        type: "result",
        stopReason,
        ...(text !== undefined ? { text } : {}),
        ...(usage ? { usage } : {}),
      },
    ];
  }
  return [];
}

/** Whole stdout buffer → ordered messages. Unknown or partial lines are skipped. */
export function parseStreamOutput(stdout: string): ClaudeMessage[] {
  return stdout.split(/\r?\n/).flatMap((line) => parseStreamLine(line));
}
