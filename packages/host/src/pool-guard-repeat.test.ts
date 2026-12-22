import { describe, expect, it } from "vitest";
import {
  REPEAT_LIMIT,
  repeatedCommandError,
  repeatedFailure,
  repeatedFailureNote,
  resetCommandRepeatsAfterEdit,
} from "./pool-guard-repeat.js";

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

describe("edit-test-fix command repeat guard", () => {
  it("resets command repeat counts after a successful file edit, allowing progress across different errors", () => {
    const counts = new Map<string, number>();
    const errCounts = new Map<string, number>();
    const cmd = '{"command":"node test.mjs"}';
    expect(repeatedFailure(counts, "propose_command", cmd, true).stop).toBe(false);
    expect(
      repeatedCommandError(errCounts, "propose_command", cmd, "AssertionError: A", true).stop,
    ).toBe(false);
    resetCommandRepeatsAfterEdit(counts);
    expect(repeatedFailure(counts, "propose_command", cmd, true).stop).toBe(false);
    expect(
      repeatedCommandError(errCounts, "propose_command", cmd, "AssertionError: B", true).stop,
    ).toBe(false);
    resetCommandRepeatsAfterEdit(counts);
    expect(repeatedFailure(counts, "propose_command", cmd, true).stop).toBe(false);
    expect(
      repeatedCommandError(errCounts, "propose_command", cmd, "AssertionError: C", true).stop,
    ).toBe(false);
  });

  it("still stops after 3 identical command errors even with edits in between", () => {
    const errCounts = new Map<string, number>();
    const cmd = '{"command":"node test.mjs"}';
    expect(
      repeatedCommandError(
        errCounts,
        "propose_command",
        cmd,
        "src/events.ts:12:5 TS2532 undefined",
        true,
      ).stop,
    ).toBe(false);
    expect(
      repeatedCommandError(
        errCounts,
        "propose_command",
        cmd,
        "src/events.ts:14:5 TS2532 undefined",
        true,
      ).stop,
    ).toBe(false);
    expect(
      repeatedCommandError(
        errCounts,
        "propose_command",
        cmd,
        "src/events.ts:14:5 TS2532 undefined",
        true,
      ).stop,
    ).toBe(true);
  });

  it("clears command error counts on success", () => {
    const errCounts = new Map<string, number>();
    const cmd = '{"command":"node test.mjs"}';
    repeatedCommandError(errCounts, "propose_command", cmd, "boom", true);
    repeatedCommandError(errCounts, "propose_command", cmd, "boom", true);
    expect(repeatedCommandError(errCounts, "propose_command", cmd, "ok", false).stop).toBe(false);
    expect(repeatedCommandError(errCounts, "propose_command", cmd, "boom", true).stop).toBe(false);
  });

  it("distinguishes different Gradle/Cargo errors even when the first 500 chars are identical daemon boilerplate", () => {
    const errCounts = new Map<string, number>();
    const cmd = '{"command":"gradlew.bat :composeApp:compileKotlin --no-daemon"}';
    const banner =
      "Command failed: [exit=1 duration=21000ms cwd=C:/repo]\n" +
      "To honour the JVM settings for this build a single-use Daemon process will be forked. ".repeat(
        8,
      ) +
      "\n";
    expect(
      repeatedCommandError(
        errCounts,
        "propose_command",
        cmd,
        `${banner}e: file:///C:/repo/Main.kt:10:5 Unresolved reference 'foo'.`,
        true,
      ).stop,
    ).toBe(false);
    expect(
      repeatedCommandError(
        errCounts,
        "propose_command",
        cmd,
        `${banner}e: file:///C:/repo/Main.kt:20:5 Unresolved reference 'bar'.`,
        true,
      ).stop,
    ).toBe(false);
    expect(
      repeatedCommandError(
        errCounts,
        "propose_command",
        cmd,
        `${banner}e: file:///C:/repo/Main.kt:30:5 Type mismatch: String vs Int.`,
        true,
      ).stop,
    ).toBe(false);
  });
});
