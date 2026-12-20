import type { ClaudeMessage } from "./runtime.js";
import { parseTokenUsage } from "./usage.js";

type Block = { type?: string; text?: unknown; id?: unknown; name?: unknown; input?: unknown };

/** The Claude Code tool that asks the person a question and waits for the answer. */
const QUESTION_TOOL = "AskUserQuestion";

/**
 * Claude Code 2.1.353+: when background work starts another turn, the result line holds only the last answer and
 * `earlier_results` holds the answers before it. All of them, oldest first, are the reply.
 */
export function withEarlierResults(earlier: unknown, result: unknown): string | undefined {
  const parts = (Array.isArray(earlier) ? earlier : [])
    .map((e) => {
      if (typeof e === "string") return e;
      const o = (e ?? {}) as { result?: unknown; text?: unknown };
      return typeof o.result === "string" ? o.result : typeof o.text === "string" ? o.text : "";
    })
    .filter((s) => s.trim());
  if (typeof result === "string") parts.push(result);
  return parts.length ? parts.join("\n\n") : undefined;
}

/** Parse one NDJSON line from `claude -p --output-format stream-json --verbose`. */
export function parseStreamLine(line: string): ClaudeMessage[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return [];
  let d: {
    type?: string;
    subtype?: string;
    is_error?: boolean;
    result?: unknown;
    earlier_results?: unknown;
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
    const blocks = d.message?.content ?? [];
    // Once Claude asks a question, the other actions it planned in this same reply wait for the
    // answer. The next reply, after the answer, may plan actions again.
    const asksQuestion = blocks.some((b) => b?.type === "tool_use" && b.name === QUESTION_TOOL);
    for (const block of blocks) {
      if (block?.type === "text" && typeof block.text === "string" && block.text) {
        out.push({ type: "assistant", text: block.text });
      } else if (block?.type === "tool_use") {
        if (asksQuestion && block.name !== QUESTION_TOOL) continue;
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
    const text = withEarlierResults(d.earlier_results, d.result);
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
