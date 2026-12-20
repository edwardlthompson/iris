import { describe, expect, it } from "vitest";
import { REPEAT_LIMIT, repeatedFailure, repeatedFailureNote } from "./pool-guard-repeat.js";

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

describe("repeatedFailure stops the run at the limit", () => {
  it("does not stop on the first or second identical failure", () => {
    const counts = new Map<string, number>();
    expect(repeatedFailure(counts, "edit_file", "{}", true).stop).toBe(false);
    expect(repeatedFailure(counts, "edit_file", "{}", true).stop).toBe(false);
  });

  it("stops on the third identical failure, and reports the count", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < REPEAT_LIMIT - 1; i += 1) repeatedFailure(counts, "edit_file", "{}", true);
    const third = repeatedFailure(counts, "edit_file", "{}", true);
    expect(third.stop).toBe(true);
    expect(third.repeats).toBe(3);
  });

  it("never stops on a success", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 5; i += 1) {
      expect(repeatedFailure(counts, "edit_file", "{}", false).stop).toBe(false);
    }
  });

  it("does not stop when the input changes between failures", () => {
    const counts = new Map<string, number>();
    repeatedFailure(counts, "edit_file", '{"path":"a.kt"}', true);
    repeatedFailure(counts, "edit_file", '{"path":"a.kt"}', true);
    expect(repeatedFailure(counts, "edit_file", '{"path":"b.kt"}', true).stop).toBe(false);
  });
});
