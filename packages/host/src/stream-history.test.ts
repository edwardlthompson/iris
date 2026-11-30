import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  beginStreamTurn,
  endLegTurn,
  endStreamTurn,
  recentStreamTurns,
  recordLegStep,
  recordStreamEvent,
} from "./stream-history.js";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-stream-"));
  process.env.IRIS_STREAM_DIR = dir;
});

afterEach(() => {
  endStreamTurn();
  delete process.env.IRIS_STREAM_DIR;
});

describe("stream history", () => {
  it("starts a prompt with a divider event and tags each event with its turn and sequence", () => {
    const first = beginStreamTurn("fix the build", 1000);
    expect(first).toMatchObject({ kind: "turn", seq: 0, prompt: "fix the build" });
    const tagged = recordStreamEvent({ kind: "tool", verb: "reading", target: "a.ts", at: 1001 });
    expect(tagged).toMatchObject({ kind: "tool", turn: first.turn, seq: 1 });
  });

  it("returns nothing when no prompt is running", () => {
    expect(recordStreamEvent({ kind: "tool", at: 1 })).toBeNull();
  });

  it("merges thought text into one line on disk, but keeps every delta live", () => {
    const turn = beginStreamTurn("hello", 2000).turn;
    recordStreamEvent({ kind: "thought", part: "text", text: "Fixing ", at: 1 });
    const last = recordStreamEvent({ kind: "thought", part: "text", text: "the build", at: 2 });
    expect(last).toMatchObject({ text: "the build", seq: 2 });
    recordStreamEvent({ kind: "tool", verb: "running", target: "pnpm test", at: 3 });
    endStreamTurn();
    const file = readdirSync(dir).find((f) => f.startsWith(turn))!;
    const lines = readFileSync(join(dir, file), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(lines.map((l) => l.kind)).toEqual(["turn", "thought", "tool"]);
    expect(lines[1].text).toBe("Fixing the build");
  });

  it("returns the recent prompts with the running one's thought text included", () => {
    beginStreamTurn("one", 3000);
    recordStreamEvent({ kind: "end", stopReason: "submitted", at: 1 });
    endStreamTurn();
    beginStreamTurn("two", 4000);
    recordStreamEvent({ kind: "thought", part: "text", text: "still going", at: 2 });
    const turns = recentStreamTurns(5);
    expect(turns.map((t) => t.prompt)).toEqual(["one", "two"]);
    expect(turns[1]!.active).toBe(true);
    expect(turns[1]!.events.at(-1)).toMatchObject({ kind: "thought", text: "still going" });
  });

  it("records a leg step only while its own turn is still running", () => {
    const turn = beginStreamTurn("ask cursor", 5000).turn;
    expect(recordLegStep(turn, { kind: "start", model: "Cursor", at: 1 })).toMatchObject({
      kind: "start",
      turn,
      seq: 1,
    });
    endLegTurn(turn);
    expect(recordLegStep(turn, { kind: "end", stopReason: "submitted", at: 2 })).toBeNull();
    beginStreamTurn("a newer prompt", 6000);
    expect(recordLegStep(turn, { kind: "thought", part: "text", text: "late", at: 3 })).toBeNull();
  });

  it("ends a turn only when it is the running one", () => {
    const older = beginStreamTurn("older", 7000).turn;
    const newer = beginStreamTurn("newer", 8000).turn;
    endLegTurn(older);
    expect(recordLegStep(newer, { kind: "end", stopReason: "submitted", at: 1 })).not.toBeNull();
    expect(older).not.toBe(newer);
  });

  it("keeps only the newest prompts on disk", () => {
    for (let i = 0; i < 35; i += 1) {
      beginStreamTurn(`p${i}`, 10_000 + i);
      endStreamTurn();
    }
    expect(readdirSync(dir).filter((f) => f.endsWith(".jsonl"))).toHaveLength(2);
  });
});
