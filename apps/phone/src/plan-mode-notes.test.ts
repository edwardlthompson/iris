import { describe, expect, it } from "vitest";
import {
  NOTES_PER_STEP,
  NOTE_MAX,
  stepPrompt,
  withStepNote,
  withoutStepNote,
} from "../www/plan-mode.js";

const steps = ["Add the retry wrapper", "Wire the retry into the sync job", "Write the tests"];

describe("comments on plan steps (A-030, A-031)", () => {
  it("runs a step with the same prompt as before when it has no comments", () => {
    expect(stepPrompt(0, steps, "Sync fix", [])).toBe(
      "Execute step 1/3 of our approved plan (Sync fix): Add the retry wrapper",
    );
    expect(stepPrompt(1, steps, "", undefined)).toBe(
      "Execute step 2/3 of our approved plan (Plan): Wire the retry into the sync job",
    );
  });

  it("adds the owner's comments on that step, in order, and no others", () => {
    const notes = [[], ["Use exponential backoff", "Cap it at 5 tries"], ["Not this one"]];
    const prompt = stepPrompt(1, steps, "Sync fix", notes);
    expect(prompt).toContain(
      "The owner's comments on this step:\n- Use exponential backoff\n- Cap it at 5 tries",
    );
    expect(prompt).not.toContain("Not this one");
    expect(stepPrompt(0, steps, "Sync fix", notes)).not.toContain("comments on this step");
  });

  it("adds a comment with trimmed text, no control characters, and a length cap", () => {
    const long = "x".repeat(NOTE_MAX + 50);
    const notes = withStepNote([], 0, `  keep it small\u0007\n${long}  `);
    expect(notes[0]).toHaveLength(1);
    expect(notes[0]?.[0]?.startsWith("keep it small ")).toBe(true);
    // eslint-disable-next-line no-control-regex
    expect(notes[0]?.[0]).not.toMatch(/[\u0000-\u001f]/);
    expect(notes[0]?.[0]?.length).toBeLessThanOrEqual(NOTE_MAX);
  });

  it("refuses an empty comment and a comment past the per-step limit", () => {
    const start = withStepNote([], 0, "   ");
    expect(start).toEqual([]);
    let notes: string[][] = [];
    for (let n = 0; n < NOTES_PER_STEP + 2; n++) notes = withStepNote(notes, 0, `note ${n}`);
    expect(notes[0]).toHaveLength(NOTES_PER_STEP);
  });

  it("keeps the input unchanged, so a refused comment changes nothing", () => {
    const before = [["one"]];
    const after = withStepNote(before, 0, "two");
    expect(before).toEqual([["one"]]);
    expect(after).toEqual([["one", "two"]]);
    expect(withStepNote(before, 0, "")).toBe(before);
  });

  it("removes one comment from one step", () => {
    const notes = [["a", "b"], ["c"]];
    expect(withoutStepNote(notes, 0, 0)).toEqual([["b"], ["c"]]);
    expect(withoutStepNote(notes, 1, 0)).toEqual([["a", "b"], []]);
  });
});
