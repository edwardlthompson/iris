import { describe, expect, it } from "vitest";
import { shapePrompt } from "./shape.js";

const CHECKS = ["pnpm lint", "pnpm test"];
const TASK = "Fix the typo in the README title.";

describe("shapePrompt", () => {
  it("leaves a question as typed", () => {
    const r = shapePrompt("How does the router pick a leg?", "claude", CHECKS);
    expect(r.text).toBe("How does the router pick a leg?");
    expect(r.record.changed).toBe(false);
  });

  it("leaves a fixed-reply instruction as typed", () => {
    const text = "Reply with exactly one word: pong. Do not use any tools.";
    expect(shapePrompt(text, "claude", CHECKS).text).toBe(text);
  });

  it("adds the missing sections to a task and keeps the user's text verbatim", () => {
    const r = shapePrompt(TASK, "claude", CHECKS);
    expect(r.record).toEqual({
      family: "claude",
      changed: true,
      added: ["done", "checks", "evidence", "constraints"],
    });
    expect(r.text.startsWith(TASK)).toBe(true);
    expect(r.text).toContain("## Done when");
    expect(r.text).toContain("## Checks");
    expect(r.text).toContain("`pnpm lint`, `pnpm test`");
    expect(r.text).toContain("show the command you ran for each check and its output");
  });

  it("is idempotent", () => {
    const once = shapePrompt(TASK, "gpt", CHECKS).text;
    const twice = shapePrompt(once, "gpt", CHECKS);
    expect(twice.text).toBe(once);
    expect(twice.record.changed).toBe(false);
  });

  it("keeps a Done when section the user wrote and adds only what is missing", () => {
    const text =
      "Fix the bug in parseLeg.\n\n## Done when\n- parseLeg returns the leg for every id.";
    const r = shapePrompt(text, "claude", CHECKS);
    expect(r.record.added).toEqual(["checks", "evidence", "constraints"]);
    expect(r.text.match(/## Done when/g)).toHaveLength(1);
  });

  it("does not add a check the user already asked for", () => {
    const text = `${TASK} Run pnpm test and make it pass.`;
    const r = shapePrompt(text, "claude", CHECKS);
    expect(r.record.added).not.toContain("checks");
  });

  it("uses the repo's own test command when the repo has no check scripts", () => {
    const r = shapePrompt("Add a helper to packages/host/src/util.ts", "generic", []);
    expect(r.text).toContain("Run the project's own test command and make it pass.");
  });

  it("puts Gemini's rules before the task", () => {
    const text = "Add a unit test for parseLeg.";
    const r = shapePrompt(text, "gemini", CHECKS);
    expect(r.record.changed).toBe(true);
    expect(r.text.endsWith(text)).toBe(true);
  });

  it("keeps GPT's keep-going line unless the user asks to be consulted", () => {
    const plain = shapePrompt(TASK, "gpt", CHECKS).text;
    expect(plain).toContain("Keep going until the task is done");
    const asks = shapePrompt(`${TASK} Ask me before you commit.`, "gpt", CHECKS).text;
    expect(asks).not.toContain("Keep going until the task is done");
  });

  it("never adds capital-letter emphasis to any family", () => {
    for (const family of ["claude", "gpt", "gemini", "grok", "generic"] as const) {
      const r = shapePrompt(TASK, family, CHECKS).text;
      const added = r.replace(TASK, "");
      expect(added).not.toMatch(/\b(IMPORTANT|NEVER|ALWAYS|MUST|CRITICAL)\b/);
    }
  });
});
