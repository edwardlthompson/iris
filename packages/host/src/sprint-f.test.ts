import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ensureStarterSkills, STARTER_SKILLS } from "./starter-skills.js";
import { discoverSkills } from "./skill-loader.js";

describe("Sprint F (Skills to add to Iris)", () => {
  it("F-001..F-017: seeds and discovers all 17 Sprint F skills in ~/.iris/skills", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-skills-"));
    try {
      ensureStarterSkills(dir);
      const found = discoverSkills(dir, dir);
      const names = new Set(found.map((s) => s.name));
      for (const expected of [
        "pptx",
        "pdf",
        "xlsx",
        "docx",
        "dataviz",
        "verify-ui",
        "local-models",
        "deep-researcher",
        "pr-steward",
        "routine-builder",
        "simplify",
        "explain-usage",
        "consolidate-memory",
        "skill-creator",
        "browser-task",
        "workspace-docs",
        "computer-use",
      ]) {
        expect(names.has(expected)).toBe(true);
      }
      expect(STARTER_SKILLS.length).toBeGreaterThanOrEqual(27);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
