/**
 * Live events from a Claude Code run, as they happen: what the agent is thinking, which tool it
 * runs, each file edit with its lines, and each tool result. The host forwards them to the phone
 * and the desktop, so the Live view can show the run as it goes.
 */

import { parseTokenUsage, sumTokenUsage, type TokenUsage } from "./usage.js";

export type AgentEvent =
  | { kind: "start"; model: string; at: number }
  | { kind: "thought"; part: "text" | "thinking"; text: string; at: number }
  | { kind: "tool"; id: string; name: string; verb: string; target: string; at: number }
  | {
      kind: "edit";
      id: string;
      file: string;
      mode: "create" | "rewrite" | "append" | "purge";
      removed: string[];
      added: string[];
      more: number;
      at: number;
    }
  | { kind: "result"; id: string; ok: boolean; text: string; at: number }
  | { kind: "end"; stopReason: string; at: number; usage?: TokenUsage };

type Listener = (event: AgentEvent) => void;
const listeners = new Set<Listener>();

/** Subscribe to live events. Returns a function that removes the subscription. */
export function onAgentEvent(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitAgentEvent(event: AgentEvent): void {
  for (const fn of listeners) {
    try {
      fn(event);
    } catch {
      /* one listener failing must not stop the run */
    }
  }
}

const LINE_LIMIT = 80;
const RESULT_LINES = 40;
const RESULT_LINE_CHARS = 160;
const TARGET_LIMIT = 200;

function splitLines(s: unknown): string[] {
  const text = String(s ?? "");
  return text === "" ? [] : text.replace(/\r\n/g, "\n").split("\n");
}

function capped(list: string[]): { list: string[]; more: number } {
  return { list: list.slice(0, LINE_LIMIT), more: Math.max(0, list.length - LINE_LIMIT) };
}

function clip(s: string, limit: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/** A tool result keeps its line breaks, so the stream can show its first lines as they were. */
function resultLines(s: string): string {
  return s
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))
    .filter((line) => line.trim() !== "")
    .slice(0, RESULT_LINES)
    .map((line) =>
      line.length > RESULT_LINE_CHARS ? `${line.slice(0, RESULT_LINE_CHARS - 1)}…` : line,
    )
    .join("\n");
}

/** What a tool call is doing, in words the Live view can show: reading, running, moving, removing… */
export function describeTool(
  name: string,
  input: Record<string, unknown>,
): { verb: string; target: string } {
  const str = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : "");
  switch (name) {
    case "Read":
      return { verb: "reading", target: clip(str("file_path"), TARGET_LIMIT) };
    case "Grep":
    case "Glob":
      return { verb: "searching", target: clip(str("pattern"), TARGET_LIMIT) };
    case "Bash": {
      const command = str("command");
      if (/(^|[\s;&|])(mv|move)\s|Move-Item/i.test(command)) {
        return { verb: "moving", target: clip(command, TARGET_LIMIT) };
      }
      if (/(^|[\s;&|])(rm|rmdir|del)\s|Remove-Item/i.test(command)) {
        return { verb: "removing", target: clip(command, TARGET_LIMIT) };
      }
      return { verb: "running", target: clip(command, TARGET_LIMIT) };
    }
    case "TodoWrite":
      return { verb: "planning", target: "todo list" };
    case "WebFetch":
      return { verb: "fetching", target: clip(str("url"), TARGET_LIMIT) };
    case "WebSearch":
      return { verb: "searching web", target: clip(str("query"), TARGET_LIMIT) };
    case "Task":
      return { verb: "delegating", target: clip(str("description"), TARGET_LIMIT) };
    default:
      return { verb: "using", target: name };
  }
}

/** The edit events for a file-changing tool call (Edit, MultiEdit, Write). Empty for other tools. */
export function editEvents(
  id: string,
  name: string,
  input: Record<string, unknown>,
  at: number,
): AgentEvent[] {
  const file = typeof input.file_path === "string" ? input.file_path : "";
  if (name === "Write") {
    const body = capped(splitLines(input.content));
    return [
      {
        kind: "edit",
        id,
        file,
        mode: "create",
        removed: [],
        added: body.list,
        more: body.more,
        at,
      },
    ];
  }
  if (name === "Edit" || name === "MultiEdit") {
    const pairs: Record<string, unknown>[] =
      name === "MultiEdit" && Array.isArray(input.edits)
        ? (input.edits as Record<string, unknown>[])
        : [input];
    let removed: string[] = [];
    let added: string[] = [];
    let more = 0;
    for (const pair of pairs) {
      const r = capped(splitLines(pair.old_string));
      const a = capped(splitLines(pair.new_string));
      removed = removed.concat(r.list);
      added = added.concat(a.list);
      more += r.more + a.more;
    }
    const mode = removed.length && added.length ? "rewrite" : added.length ? "append" : "purge";
    return [{ kind: "edit", id, file, mode, removed, added, more, at }];
  }
  return [];
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
      )
      .join("\n");
  }
  return "";
}

export type AgentParser = { line(raw: string): AgentEvent[] };

type JsonObject = { [key: string]: unknown };
const asObj = (v: unknown): JsonObject =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as JsonObject) : {};
const asArr = (v: unknown): JsonObject[] => (Array.isArray(v) ? (v as JsonObject[]) : []);
const asStr = (v: unknown): string => (typeof v === "string" ? v : "");

type Block = { kind: "text" | "thinking" | "tool"; id?: string; name?: string; json?: string };

/**
 * A parser for one run of `claude -p --output-format stream-json --verbose --include-partial-messages`.
 * Feed it each stdout line in order; it returns the live events that line produced.
 */
export function createAgentParser(now: () => number = Date.now): AgentParser {
  const blocks = new Map<number, Block>();
  const seenTools = new Set<string>();
  // Set by message_start. The stream_event deltas already carried this message's text, so the full
  // assistant lines must not repeat it. Claude Code sends one assistant line per content block, so
  // this flag is not reset per line; the next message_start sets it again.
  let streamed = false;
  // The usage of each assistant message, by id. Used when the result line reports none. Claude Code
  // repeats a message's usage on the line of each of its blocks, so the map keeps one entry per message.
  const messageUsage = new Map<string, TokenUsage>();

  const tool = (id: string, name: string, input: JsonObject, at: number): AgentEvent[] => {
    if (!id || seenTools.has(id)) return [];
    seenTools.add(id);
    if (name === "Edit" || name === "MultiEdit" || name === "Write")
      return editEvents(id, name, input, at);
    const { verb, target } = describeTool(name, input);
    return [{ kind: "tool", id, name, verb, target, at }];
  };

  return {
    line(raw: string): AgentEvent[] {
      const trimmed = raw.trim();
      if (!trimmed.startsWith("{")) return [];
      let d: JsonObject;
      try {
        d = asObj(JSON.parse(trimmed));
      } catch {
        return [];
      }
      const at = now();

      if (d.type === "system" && d.subtype === "init") {
        return [{ kind: "start", model: asStr(d.model), at }];
      }

      if (d.type === "stream_event") {
        const e = asObj(d.event);
        const index = Number(e.index);
        if (e.type === "message_start") {
          blocks.clear();
          streamed = true;
          return [];
        }
        if (e.type === "content_block_start") {
          const cb = asObj(e.content_block);
          if (cb.type === "text") {
            blocks.set(index, { kind: "text" });
            const text = asStr(cb.text);
            return text ? [{ kind: "thought", part: "text", text, at }] : [];
          }
          if (cb.type === "thinking") {
            blocks.set(index, { kind: "thinking" });
            return [];
          }
          if (cb.type === "tool_use") {
            blocks.set(index, { kind: "tool", id: asStr(cb.id), name: asStr(cb.name), json: "" });
          }
          return [];
        }
        if (e.type === "content_block_delta") {
          const delta = asObj(e.delta);
          if (delta.type === "text_delta") {
            return [{ kind: "thought", part: "text", text: asStr(delta.text), at }];
          }
          if (delta.type === "thinking_delta") {
            return [{ kind: "thought", part: "thinking", text: asStr(delta.thinking), at }];
          }
          if (delta.type === "input_json_delta") {
            const block = blocks.get(index);
            if (block?.kind === "tool") block.json = (block.json ?? "") + asStr(delta.partial_json);
          }
          return [];
        }
        if (e.type === "content_block_stop") {
          const block = blocks.get(index);
          if (block?.kind !== "tool") return [];
          let input: JsonObject = {};
          try {
            input = asObj(JSON.parse(block.json || "{}"));
          } catch {
            /* the input was cut short: show the call without its details */
          }
          return tool(block.id ?? "", block.name ?? "", input, at);
        }
        return [];
      }

      if (d.type === "assistant") {
        const message = asObj(d.message);
        const messageId = asStr(message.id);
        const seen = parseTokenUsage(message.usage);
        if (messageId && seen) messageUsage.set(messageId, seen);
        const out: AgentEvent[] = [];
        for (const block of asArr(asObj(d.message).content)) {
          if (block.type === "text" && asStr(block.text) && !streamed) {
            out.push({ kind: "thought", part: "text", text: asStr(block.text), at });
          } else if (block.type === "thinking" && asStr(block.thinking) && !streamed) {
            out.push({ kind: "thought", part: "thinking", text: asStr(block.thinking), at });
          } else if (block.type === "tool_use") {
            out.push(...tool(asStr(block.id), asStr(block.name), asObj(block.input), at));
          }
        }
        return out;
      }

      if (d.type === "user") {
        const out: AgentEvent[] = [];
        for (const block of asArr(asObj(d.message).content)) {
          if (block.type !== "tool_result") continue;
          out.push({
            kind: "result",
            id: asStr(block.tool_use_id),
            ok: !block.is_error,
            text: resultLines(resultText(block.content)),
            at,
          });
        }
        return out;
      }

      if (d.type === "result") {
        const subtype = asStr(d.subtype) || "success";
        const stopReason = d.is_error || subtype !== "success" ? `error:${subtype}` : "submitted";
        const usage = parseTokenUsage(d.usage) ?? sumTokenUsage([...messageUsage.values()]);
        return [{ kind: "end", stopReason, at, ...(usage ? { usage } : {}) }];
      }

      return [];
    },
  };
}
