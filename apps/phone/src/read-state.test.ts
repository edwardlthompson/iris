import { describe, expect, it } from "vitest";
import {
  LEGACY_BOTS_SEEN_KEY,
  READ_STATE_KEY,
  botReadKey,
  botSeenView,
  chatReadKey,
  loadReadState,
  markThreadRead,
  mergeReadStates,
  newerLocalMarks,
  saveReadState,
} from "../www/read-state.js";

function memStorage(initial: Record<string, string> = {}) {
  const m = new Map<string, string>(Object.entries(initial));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("client read-state cache (#112)", () => {
  it("migrates legacy iris.botsLastSeen into bot:<id> and removes the old key", () => {
    const s = memStorage({ [LEGACY_BOTS_SEEN_KEY]: JSON.stringify({ b1: 1234, b2: 5678 }) });
    const loaded = loadReadState(s);
    expect(loaded).toEqual({ "bot:b1": 1234, "bot:b2": 5678 });
    expect(s.m.has(LEGACY_BOTS_SEEN_KEY)).toBe(false);
    expect(JSON.parse(s.m.get(READ_STATE_KEY) || "{}")).toEqual({ "bot:b1": 1234, "bot:b2": 5678 });
  });

  it("merges local and remote with last-write-wins and reports local keys ahead of remote", () => {
    const local = { [botReadKey("a")]: 100, [chatReadKey("c1")]: 500 };
    const remote = { [botReadKey("a")]: 200, [chatReadKey("c1")]: 300, [botReadKey("b")]: 50 };
    expect(mergeReadStates(local, remote)).toEqual({
      "bot:a": 200,
      "chat:c1": 500,
      "bot:b": 50,
    });
    expect(newerLocalMarks(local, remote)).toEqual([{ threadKey: "chat:c1", lastReadAt: 500 }]);
    expect(botSeenView(mergeReadStates(local, remote))).toEqual({ a: 200, b: 50 });
  });

  it("keeps the same object reference when markThreadRead does not advance", () => {
    const cur = { "bot:x": 500 };
    expect(markThreadRead(cur, "bot:x", 400)).toBe(cur);
    const updated = markThreadRead(cur, "bot:x", 900);
    expect(updated).toEqual({ "bot:x": 900 });
    const s = memStorage();
    saveReadState(updated, s);
    expect(loadReadState(s)).toEqual({ "bot:x": 900 });
  });
});
