import { describe, expect, it } from "vitest";
import { isTaskPrompt } from "./task.js";

describe("isTaskPrompt", () => {
  it("treats a change request as a task", () => {
    expect(isTaskPrompt("Fix the typo in the readme title")).toBe(true);
    expect(isTaskPrompt("Add a test for parseLeg in packages/host/src/legs.ts")).toBe(true);
  });

  it("treats a polite change request as a task", () => {
    expect(isTaskPrompt("Can you fix the typo in the readme?")).toBe(true);
  });

  it("leaves questions alone", () => {
    expect(isTaskPrompt("How does the router pick a leg?")).toBe(false);
    expect(isTaskPrompt("Explain this repo")).toBe(false);
  });

  it("leaves a fixed-reply instruction alone", () => {
    expect(isTaskPrompt("Reply with exactly one word: pong. Do not use any tools.")).toBe(false);
  });

  it("leaves empty and bare words alone", () => {
    expect(isTaskPrompt("pong")).toBe(false);
    expect(isTaskPrompt("   ")).toBe(false);
  });
});
