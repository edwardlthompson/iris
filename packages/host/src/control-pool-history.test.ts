import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The text of each `runPoolTurn(...)` call in a source file, from its opening to the end of its options. */
function poolCalls(file: string, opening: RegExp): string[] {
  const src = readFileSync(join(__dirname, file), "utf8");
  return [...src.matchAll(opening)].map((m) => src.slice(m.index, m.index + 1_400));
}

// The Code chat and the bots wrap the user's text in a lock line, a persona or the earlier chat before it reaches a
// pool or Ollama turn. The turn must be told the user's own text, or the chat remembers the wrapper again on every
// turn, and the checks that read the request mistake the wrapper's words ("edit only", "write", "update") for it.
describe("the user's own text reaches the pool turn", () => {
  it("in the Code chat", () => {
    const calls = poolCalls("control.ts", /runPoolTurn\(prompt, model, \{/g);
    const codeChat = calls.find((c) => c.includes('chatKey: activeChat.get(ws) ?? "unified"'));
    expect(codeChat, "the Code chat's runPoolTurn call").toBeDefined();
    expect(codeChat).toContain("historyPrompt: routed.sentText");
  });

  it("in a bot's turn", () => {
    const calls = poolCalls("bot-run.ts", /runPoolTurn\(promptText, cand, \{/g);
    expect(calls, "the bot's runPoolTurn call").toHaveLength(1);
    expect(calls[0]).toContain("historyPrompt: coding ? coding.sentText : opts.text");
  });
});
