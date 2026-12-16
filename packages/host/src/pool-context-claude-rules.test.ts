import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claudeRulesExcerpt } from "./pool-context.js";

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-claude-rules-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe("CLAUDE.md and .claude/rules are read in coding turns (A-063)", () => {
  it("includes CLAUDE.md, and says where it came from", () => {
    writeFileSync(join(root, "CLAUDE.md"), "Always run the tests.\n");
    const text = claudeRulesExcerpt(root);
    expect(text).toContain("Repo rules (CLAUDE.md excerpt):");
    expect(text).toContain("Always run the tests.");
  });

  it("includes each .claude/rules markdown file, in name order, and skips other files", () => {
    mkdirSync(join(root, ".claude", "rules"), { recursive: true });
    writeFileSync(join(root, ".claude", "rules", "b-second.md"), "second rule\n");
    writeFileSync(join(root, ".claude", "rules", "a-first.md"), "first rule\n");
    writeFileSync(join(root, ".claude", "rules", "notes.txt"), "not a rule\n");
    const text = claudeRulesExcerpt(root);
    expect(text).toContain("Repo rule (.claude/rules/a-first.md):");
    expect(text.indexOf("first rule")).toBeLessThan(text.indexOf("second rule"));
    expect(text).not.toContain("not a rule");
  });

  it("caps each file, and the whole excerpt, so one large file cannot fill the context", () => {
    writeFileSync(join(root, "CLAUDE.md"), "x".repeat(9000));
    mkdirSync(join(root, ".claude", "rules"), { recursive: true });
    for (let i = 0; i < 10; i++) {
      writeFileSync(join(root, ".claude", "rules", `r${i}.md`), "y".repeat(3000));
    }
    const text = claudeRulesExcerpt(root);
    expect(text.length).toBeLessThanOrEqual(6100);
  });

  it("returns nothing when the repo has no such files", () => {
    expect(claudeRulesExcerpt(root)).toBe("");
  });
});
