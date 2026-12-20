import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ReadMarkSchema, ReadStateMsgSchema } from "@iris/protocol";
import { applyHostReadMark, loadHostReadState, mergeReadMark } from "./read-state.js";

describe("read-state sync (#112)", () => {
  it("validates read_mark and read_state payloads strictly", () => {
    expect(
      ReadMarkSchema.safeParse({ type: "read_mark", threadKey: "bot:abc", lastReadAt: 100 })
        .success,
    ).toBe(true);
    expect(
      ReadMarkSchema.safeParse({ type: "read_mark", threadKey: "", lastReadAt: 100 }).success,
    ).toBe(false);
    expect(
      ReadMarkSchema.safeParse({ type: "read_mark", threadKey: "bot:abc", lastReadAt: -1 }).success,
    ).toBe(false);
    expect(
      ReadStateMsgSchema.safeParse({ type: "read_state", state: { "chat:unified": 42 } }).success,
    ).toBe(true);
  });

  it("merges marks using last-write-wins (never regresses)", () => {
    const start = { "bot:1": 500 };
    expect(mergeReadMark(start, "bot:1", 400)).toBe(start);
    expect(mergeReadMark(start, "bot:1", 500)).toBe(start);
    expect(mergeReadMark(start, "bot:1", 600)).toEqual({ "bot:1": 600 });
    expect(mergeReadMark(start, "chat:x", 10)).toEqual({ "bot:1": 500, "chat:x": 10 });
  });

  it("persists to disk atomically and ignores older updates", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-readstate-"));
    const file = join(dir, "read-state.json");
    try {
      expect(loadHostReadState(file)).toEqual({});
      const first = applyHostReadMark("bot:a", 1000, file);
      expect(first.changed).toBe(true);
      expect(first.state).toEqual({ "bot:a": 1000 });
      const older = applyHostReadMark("bot:a", 900, file);
      expect(older.changed).toBe(false);
      expect(older.state).toEqual({ "bot:a": 1000 });
      const next = applyHostReadMark("chat:unified", 2000, file);
      expect(next.changed).toBe(true);
      expect(loadHostReadState(file)).toEqual({ "bot:a": 1000, "chat:unified": 2000 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
