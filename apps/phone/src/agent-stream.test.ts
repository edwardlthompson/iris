import { beforeEach, describe, expect, it } from "vitest";
import {
  advanceAgentReveal,
  agentRevealPending,
  visibleItems,
  agentStreamCount,
  applyAgentEvents,
  applyStreamHistory,
  durationText,
  renderStreamItem,
  resetAgentStream,
  agentStreamItems,
  tokensPart,
  tokensText,
} from "../www/agent-stream.js";

const at = Date.now();

/** Runs 16ms frames until every streamed thought has typed out. */
function typeOut(): void {
  for (let i = 0; i < 10_000 && agentRevealPending(); i++) advanceAgentReveal(16);
}

describe("agent stream", () => {
  beforeEach(() => resetAgentStream());

  it("joins streamed words into one thought while it is still being written", () => {
    applyAgentEvents([
      { kind: "thought", part: "text", text: "Fixing ", at },
      { kind: "thought", part: "text", text: "the build", at },
    ]);
    const [it] = agentStreamItems();
    expect(agentStreamCount()).toBe(1);
    expect(it.text).toBe("Fixing the build");
    expect(it.open).toBe(true);
  });

  it("closes a thought when the next step starts, so its caret stops", () => {
    applyAgentEvents([
      { kind: "thought", part: "thinking", text: "check the diff", at },
      { kind: "tool", verb: "reading", target: "src/a.ts", name: "Read", at },
    ]);
    const [think, tool] = agentStreamItems();
    expect(think.open).toBe(false);
    expect(tool.kind).toBe("tool");
    // The caret stays while the closed thought is still typing out, then stops.
    expect(renderStreamItem(think)).toContain("as-caret");
    typeOut();
    expect(renderStreamItem(think)).not.toContain("as-caret");
  });

  it("starts a new thought when the kind changes from thinking to text", () => {
    applyAgentEvents([
      { kind: "thought", part: "thinking", text: "hmm", at },
      { kind: "thought", part: "text", text: "Done", at },
    ]);
    expect(agentStreamCount()).toBe(2);
  });

  it("shows moves and removals with their own tone", () => {
    applyAgentEvents([
      { kind: "tool", verb: "removing", target: "rm -rf build", name: "Bash", at },
      { kind: "tool", verb: "moving", target: "mv a.ts b.ts", name: "Bash", at },
    ]);
    const [rm, mv] = agentStreamItems();
    expect(renderStreamItem(rm)).toContain("tone-remove");
    expect(renderStreamItem(mv)).toContain("tone-move");
    expect(renderStreamItem(rm)).toContain("REMOVING");
  });

  it("draws an edit with its removed and added lines and their counts", () => {
    applyAgentEvents([
      {
        kind: "edit",
        file: "src/a.ts",
        mode: "rewrite",
        removed: ["let a = 1"],
        added: ["const a = 1", "export { a }"],
        more: 0,
        at,
      },
    ]);
    const html = renderStreamItem(agentStreamItems()[0]);
    expect(html).toContain("REWRITE");
    expect(html).toContain("src/a.ts");
    expect(html).toContain("+2");
    expect(html).toContain("−1");
    expect(html).toContain("const a = 1");
    expect(html).toContain("let a = 1");
  });

  it("marks failed results and shows only the first lines, with a count of the rest", () => {
    const text = Array.from({ length: 10 }, (_, i) => `line${i + 1}`).join("\n");
    applyAgentEvents([{ kind: "result", ok: false, text, at }]);
    const html = renderStreamItem(agentStreamItems()[0]);
    expect(html).toContain("as-res err");
    expect(html).toContain("line8");
    expect(html).toContain("… 2 more lines");
    expect(html).not.toContain("line9");
  });

  it("ends a turn with its stop reason", () => {
    applyAgentEvents([{ kind: "end", stopReason: "submitted", at }]);
    expect(renderStreamItem(agentStreamItems()[0])).toContain("turn complete · submitted");
  });

  it("escapes text from the agent", () => {
    applyAgentEvents([{ kind: "thought", part: "text", text: "<img src=x onerror=alert(1)>", at }]);
    typeOut();
    const html = renderStreamItem(agentStreamItems()[0]);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("keeps the newest 600 items", () => {
    applyAgentEvents(
      Array.from({ length: 650 }, (_, i) => ({
        kind: "tool",
        verb: "running",
        target: `cmd ${i}`,
        name: "Bash",
        at,
      })),
    );
    expect(agentStreamCount()).toBe(600);
    expect(agentStreamItems()[0].target).toBe("cmd 50");
  });

  it("ignores events it does not know", () => {
    expect(applyAgentEvents([{ kind: "mystery", at }])).toBe(false);
    expect(agentStreamCount()).toBe(0);
  });

  it("shows a routing note as its own line, with no model or stop reason", () => {
    applyAgentEvents([{ kind: "note", text: "Auto: Stage 1 rated it Savings.", at }]);
    const [note] = agentStreamItems();
    expect(note.kind).toBe("note");
    const html = renderStreamItem(note);
    expect(html).toContain("as-note");
    expect(html).toContain("Auto: Stage 1 rated it Savings.");
    expect(html).not.toContain("session started");
  });

  it("shows the total time a turn took next to its tokens", () => {
    applyAgentEvents([
      { kind: "turn", turn: "t9", seq: 0, prompt: "go", at },
      {
        kind: "end",
        turn: "t9",
        seq: 1,
        stopReason: "end_turn",
        usage: { inputTokens: 10, outputTokens: 5 },
        at: at + 65_000,
      },
    ]);
    const end = agentStreamItems().find((i) => i.kind === "end")!;
    expect(end.elapsedMs).toBe(65_000);
    expect(renderStreamItem(end)).toContain("5 out · 1m 05s ──");
  });

  it("measures an end that names no turn from the newest prompt", () => {
    applyAgentEvents([
      { kind: "turn", prompt: "go", at },
      { kind: "end", stopReason: "submitted", at: at + 8_000 },
    ]);
    expect(renderStreamItem(agentStreamItems().find((i) => i.kind === "end")!)).toContain(
      "· 8s ──",
    );
  });

  it("omits the time when the start is unknown", () => {
    applyAgentEvents([{ kind: "end", stopReason: "submitted", at }]);
    expect(renderStreamItem(agentStreamItems()[0]!)).not.toMatch(/\d+s ──/);
  });

  it("formats durations", () => {
    expect(durationText(0)).toBe("0s");
    expect(durationText(59_400)).toBe("59s");
    expect(durationText(3_725_000)).toBe("1h 02m");
    expect(durationText(null)).toBe("");
  });

  it("shows the tokens a run read and wrote on its end line", () => {
    applyAgentEvents([
      { kind: "end", stopReason: "submitted", usage: { inputTokens: 1002, outputTokens: 50 }, at },
    ]);
    const html = renderStreamItem(agentStreamItems()[0]);
    expect(html).toContain("turn complete · submitted");
    expect(html).toContain("1.0k in");
    expect(html).toContain("50 out");
  });

  it("shows a command-line leg's total tokens with the time it took", () => {
    applyAgentEvents([
      { kind: "turn", turn: "t10", seq: 0, prompt: "go", at },
      {
        kind: "end",
        turn: "t10",
        seq: 1,
        stopReason: "end_turn",
        usage: { totalTokens: 1500 },
        at: at + 65_000,
      },
    ]);
    const html = renderStreamItem(agentStreamItems().find((i) => i.kind === "end")!);
    expect(html).toContain("1.5k tokens · 1m 05s ──");
  });

  it("gives the tokens part for a turn's end line", () => {
    expect(tokensPart(null)).toBe("");
    expect(tokensPart({ inputTokens: 0, outputTokens: 0, totalTokens: 0 })).toBe("");
    expect(tokensPart({ inputTokens: 1002, outputTokens: 50, totalTokens: 0 })).toBe(
      " · 1.0k in · 50 out",
    );
    expect(tokensPart({ inputTokens: 0, outputTokens: 0, totalTokens: 2000 })).toBe(
      " · 2.0k tokens",
    );
  });

  it("shows no token count when the run reported none", () => {
    applyAgentEvents([{ kind: "end", stopReason: "submitted", at }]);
    expect(renderStreamItem(agentStreamItems()[0])).not.toContain(" in · ");
  });

  it("writes token counts in short form", () => {
    expect(tokensText(999)).toBe("999");
    expect(tokensText(1002)).toBe("1.0k");
    expect(tokensText(2_000_000)).toBe("2.0M");
  });

  it("shows a divider for each prompt", () => {
    applyAgentEvents([{ kind: "turn", turn: "t1", seq: 0, prompt: "fix the build", at }]);
    expect(renderStreamItem(agentStreamItems()[0])).toContain("as-prompt");
    expect(renderStreamItem(agentStreamItems()[0])).toContain("fix the build");
  });

  it("applies an event only once when it arrives in both the history and the live stream", () => {
    applyStreamHistory([
      {
        id: "t1",
        events: [
          { kind: "tool", turn: "t1", seq: 1, verb: "reading", target: "a.ts", name: "Read", at },
        ],
      },
    ]);
    const changed = applyAgentEvents([
      { kind: "tool", turn: "t1", seq: 1, verb: "reading", target: "a.ts", name: "Read", at },
      { kind: "end", turn: "t1", seq: 2, stopReason: "submitted", at },
    ]);
    expect(changed).toBe(true);
    expect(agentStreamCount()).toBe(2);
  });

  it("replaces the stream with the history, oldest prompt first", () => {
    applyAgentEvents([{ kind: "end", turn: "old", seq: 1, stopReason: "submitted", at }]);
    const count = applyStreamHistory([
      {
        id: "t1",
        events: [
          { kind: "turn", turn: "t1", seq: 0, prompt: "first", at },
          { kind: "end", turn: "t1", seq: 1, stopReason: "submitted", at },
        ],
      },
      { id: "t2", events: [{ kind: "turn", turn: "t2", seq: 0, prompt: "second", at }] },
    ]);
    expect(count).toBe(3);
    expect(agentStreamItems()[0].prompt).toBe("first");
    expect(agentStreamItems()[2].prompt).toBe("second");
  });

  it("folds a continuing thought into one item across history and live events", () => {
    applyStreamHistory([
      {
        id: "t1",
        events: [{ kind: "thought", part: "text", text: "Fixing ", turn: "t1", seq: 3, at }],
      },
    ]);
    applyAgentEvents([
      { kind: "thought", part: "text", text: "the build", turn: "t1", seq: 4, at },
    ]);
    expect(agentStreamItems()[0].text).toBe("Fixing the build");
  });
});

describe("agent stream typing", () => {
  beforeEach(() => resetAgentStream());

  it("types a live thought out: it starts with nothing shown and reveals as time passes", () => {
    applyAgentEvents([{ kind: "thought", part: "text", text: "Reading the file", at }]);
    const [it] = agentStreamItems();
    expect(it.shown).toBe(0);
    expect(agentRevealPending()).toBe(true);
    advanceAgentReveal(1000);
    expect(it.shown).toBeGreaterThan(0);
    expect(it.shown).toBeLessThan("Reading the file".length);
  });

  it("shows replayed history whole, without typing it out again", () => {
    applyStreamHistory([
      {
        id: "t1",
        events: [{ kind: "thought", part: "text", text: "Done.", turn: "t1", seq: 1, at }],
      },
    ]);
    expect(agentStreamItems()[0].shown).toBe(5);
    expect(agentRevealPending()).toBe(false);
  });

  it("holds later lines back until the thought in progress has typed out", () => {
    applyAgentEvents([
      { kind: "thought", part: "text", text: "First", at },
      { kind: "tool", verb: "reading", target: "a.ts", name: "Read", at },
    ]);
    expect(visibleItems().map((it) => it.kind)).toEqual(["thought"]);
    typeOut();
    expect(visibleItems().map((it) => it.kind)).toEqual(["thought", "tool"]);
  });

  it("renders only the part of a thought typed so far, with its caret", () => {
    applyAgentEvents([{ kind: "thought", part: "text", text: "Hello there", at }]);
    const [it] = agentStreamItems();
    it.shown = 5;
    const html = renderStreamItem(it);
    expect(html).toContain("Hello");
    expect(html).not.toContain("there");
    expect(html).toContain("as-caret");
  });
});
