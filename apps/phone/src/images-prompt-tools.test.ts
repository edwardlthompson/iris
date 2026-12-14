import { describe, expect, it } from "vitest";
import {
  EXAMPLE_PROMPTS,
  PROMPT_HISTORY_MAX,
  addPromptHistory,
  improvePrompt,
  loadPromptHistory,
  savePromptHistory,
} from "../www/images-prompt-tools.js";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    data,
  };
}

describe("prompt history", () => {
  it("puts the newest prompt first and drops a repeat, ignoring case", () => {
    let list = addPromptHistory([], "a red fox");
    list = addPromptHistory(list, "a blue whale");
    list = addPromptHistory(list, "A Red Fox");
    expect(list).toEqual(["A Red Fox", "a blue whale"]);
  });

  it("ignores blank prompts and keeps at most the limit", () => {
    expect(addPromptHistory(["x"], "   ")).toEqual(["x"]);
    let list: string[] = [];
    for (let i = 0; i < PROMPT_HISTORY_MAX + 5; i++) list = addPromptHistory(list, `p${i}`);
    expect(list).toHaveLength(PROMPT_HISTORY_MAX);
    expect(list[0]).toBe(`p${PROMPT_HISTORY_MAX + 4}`);
  });

  it("saves and loads through storage, and survives bad stored data", () => {
    const storage = fakeStorage();
    savePromptHistory(storage, ["one", "two"]);
    expect(loadPromptHistory(storage)).toEqual(["one", "two"]);
    expect(loadPromptHistory(fakeStorage({ "iris.imagePromptHistory": "not json" }))).toEqual([]);
    expect(loadPromptHistory(fakeStorage({ "iris.imagePromptHistory": '{"a":1}' }))).toEqual([]);
    expect(loadPromptHistory(null)).toEqual([]);
  });
});

describe("example prompts and the prompt improver", () => {
  it("offers a few non-empty example prompts", () => {
    expect(EXAMPLE_PROMPTS.length).toBeGreaterThanOrEqual(3);
    for (const p of EXAMPLE_PROMPTS) expect(p.trim().length).toBeGreaterThan(0);
  });

  it("adds detail words the prompt does not already have", () => {
    expect(improvePrompt("a lighthouse at dusk")).toBe(
      "a lighthouse at dusk, highly detailed, sharp focus, natural lighting",
    );
    expect(improvePrompt("a fox, Sharp Focus")).toBe(
      "a fox, Sharp Focus, highly detailed, natural lighting",
    );
  });

  it("leaves a blank prompt blank", () => {
    expect(improvePrompt("   ")).toBe("");
  });
});
