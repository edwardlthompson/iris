import { describe, expect, it } from "vitest";
import { createReadingKeeper } from "./reading-keeper.js";

// A late answer arrived after its call had already timed out. It is kept too, so the next timed-out call gives it.
describe("reading keeper: a late answer is kept for the next timed-out call", () => {
  it("gives a late answer to the next timed-out call inside the window", () => {
    const keeper = createReadingKeeper(60_000);
    keeper.keep<boolean, null>("cli-antigravity", null, null, false, 1_000);
    keeper.record<boolean>("cli-antigravity", true, 1_500);
    expect(keeper.keep<boolean, null>("cli-antigravity", null, null, false, 2_000)).toBe(true);
  });

  it("does not give a late answer that is older than the window", () => {
    const keeper = createReadingKeeper(60_000);
    keeper.record<boolean>("cli-antigravity", true, 1_000);
    expect(keeper.keep<boolean, null>("cli-antigravity", null, null, false, 61_001)).toBe(false);
  });
});

// A probe that timed out answers null (its sentinel); a real answer is never null, not even an empty list or a false.
describe("reading keeper: a timed-out call gives the last real answer for a while", () => {
  it("uses a real answer as it is", () => {
    const keeper = createReadingKeeper(60_000);
    const models = ["qwen3.6"];
    expect(keeper.keep<string[], null>("ollama-models", models, null, [], 1_000)).toBe(models);
  });

  it("gives the last real answer when a later call times out inside the window", () => {
    const keeper = createReadingKeeper(60_000);
    const models = ["qwen3.6"];
    keeper.keep<string[], null>("ollama-models", models, null, [], 1_000);
    expect(keeper.keep<string[], null>("ollama-models", null, null, [], 30_000)).toBe(models);
  });

  it("gives the fallback once the remembered answer is older than the window", () => {
    const keeper = createReadingKeeper(60_000);
    keeper.keep<string[], null>("ollama-models", ["qwen3.6"], null, [], 1_000);
    expect(keeper.keep<string[], null>("ollama-models", null, null, [], 61_001)).toEqual([]);
  });

  it("takes a real empty answer as real, so a timeout after it does not bring back the older list", () => {
    const keeper = createReadingKeeper(60_000);
    keeper.keep<string[], null>("ollama-models", ["qwen3.6"], null, [], 1_000);
    const empty: string[] = [];
    expect(keeper.keep<string[], null>("ollama-models", empty, null, [], 2_000)).toBe(empty);
  });

  it("gives the fallback on a timeout when nothing was remembered yet", () => {
    const keeper = createReadingKeeper(60_000);
    expect(keeper.keep<boolean, null>("bin-opencode", null, null, false, 1_000)).toBe(false);
  });

  it("keeps a real true and a real false, and returns them on a timeout", () => {
    const keeper = createReadingKeeper(60_000);
    keeper.keep<boolean, null>("bin-opencode", true, null, false, 1_000);
    expect(keeper.keep<boolean, null>("bin-opencode", null, null, false, 2_000)).toBe(true);
    keeper.keep<boolean, null>("bin-aider", false, null, true, 1_000);
    expect(keeper.keep<boolean, null>("bin-aider", null, null, true, 2_000)).toBe(false);
  });

  it("keeps each probe's answer apart from the others", () => {
    const keeper = createReadingKeeper(60_000);
    keeper.keep<boolean, null>("bin-opencode", true, null, false, 1_000);
    expect(keeper.keep<boolean, null>("bin-aider", null, null, false, 2_000)).toBe(false);
    expect(keeper.keep<boolean, null>("bin-opencode", null, null, false, 2_000)).toBe(true);
  });
});
