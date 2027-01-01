import type { createCliClaudeRuntime } from "@iris/adapter-claude";

/**
 * The Claude adapter answers a run with its closing result only, so a list written before a tool call and followed by a
 * short "Done" never reaches the chat record, and the next turn cannot see it. These helpers keep every assistant
 * message of the run, in order, as it streams. The adapter's own answer is unchanged.
 */

type ClaudeRuntime = ReturnType<typeof createCliClaudeRuntime>;
type Streamed = { type: string; text?: unknown };

/** Passes every event through unchanged, and keeps the text of each assistant message in `into`, in order. */
export async function* tapAssistantTexts<E extends Streamed>(
  events: AsyncIterable<E>,
  into: string[],
): AsyncGenerator<E> {
  for await (const event of events) {
    if (event.type === "assistant" && typeof event.text === "string" && event.text.trim()) {
      into.push(event.text);
    }
    yield event;
  }
}

/** A Claude runtime whose streamed assistant messages are also kept in `into`. */
export function narratedRuntime(base: ClaudeRuntime, into: string[]): ClaudeRuntime {
  return {
    query: (prompt, options) => tapAssistantTexts(base.query(prompt, options), into),
  };
}

/**
 * Every text of a run for the chat record: the assistant messages as they streamed, then any closing text that is not
 * among them, so nothing the run wrote is left out.
 */
export function turnRecord(streamed: readonly string[], closing: readonly string[]): string[] {
  const all = [...streamed];
  for (const text of closing) {
    if (text.trim() && !all.includes(text)) all.push(text);
  }
  return all;
}
