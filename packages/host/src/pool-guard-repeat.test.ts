import { describe, expect, it } from "vitest";
import { REPEAT_LIMIT, repeatedFailureNote } from "./pool-guard-repeat.js";

describe("repeatedFailureNote", () => {
  it("says nothing for the first and second identical failure", () => {
    const counts = new Map<string, number>();
    expect(repeatedFailureNote(counts, "edit_file", '{"path":"a.kt"}', true)).toBe("");
    expect(repeatedFailureNote(counts, "edit_file", '{"path":"a.kt"}', true)).toBe("");
    expect(REPEAT_LIMIT).toBe(3);
  });

  it("names the count from the third identical failure on", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 2; i += 1)
      repeatedFailureNote(counts, "edit_file", '{"path":"a.kt"}', true);
    expect(repeatedFailureNote(counts, "edit_file", '{"path":"a.kt"}', true)).toMatch(
      /failed 3 times/,
    );
  });

  it("counts a success as nothing and never adds to a failure count", () => {
    const counts = new Map<string, number>();
    expect(repeatedFailureNote(counts, "edit_file", '{"path":"a.kt"}', false)).toBe("");
    expect(counts.size).toBe(0);
  });

  it("counts different inputs separately", () => {
    const counts = new Map<string, number>();
    repeatedFailureNote(counts, "edit_file", '{"path":"a.kt"}', true);
    repeatedFailureNote(counts, "edit_file", '{"path":"b.kt"}', true);
    expect(repeatedFailureNote(counts, "edit_file", '{"path":"b.kt"}', true)).toBe("");
  });
});
