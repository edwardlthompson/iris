import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { discoverSkills, formatSkillsPrompt } from "./skill-loader.js";
import { ensureStarterSkills, STARTER_SKILLS } from "./starter-skills.js";
import { buildUiBundle, computeUiManifest, resolvePhoneWwwDir } from "./ui-ota.js";

describe("Starter skills & OTA UI bundle", () => {
  it("seeds all 12 starter skills and formats active skills into prompts", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-skills-"));
    try {
      ensureStarterSkills(home);
      const found = discoverSkills(process.cwd(), home);
      expect(found.length).toBeGreaterThanOrEqual(STARTER_SKILLS.length);
      expect(found.some((s) => s.name === "code-reviewer")).toBe(true);
      expect(found.some((s) => s.name === "strategy-analyst")).toBe(true);
      const prompt = formatSkillsPrompt(
        ["code-reviewer", "test-first-verifier"],
        process.cwd(),
        home,
      );
      expect(prompt).toContain('<skill name="code-reviewer">');
      expect(prompt).toContain('<skill name="test-first-verifier">');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("computes a deterministic OTA UI manifest and bundle from apps/phone/www", () => {
    const www = resolvePhoneWwwDir();
    expect(www).not.toBeNull();
    const manifest = computeUiManifest(www!);
    expect(manifest.uiHash).toMatch(/^[a-f0-9]{16}$/);
    expect(manifest.files).toContain("index.html");
    const bundle = buildUiBundle(www!);
    expect(bundle.uiHash).toBe(manifest.uiHash);
    expect(bundle.files["index.html"]).toContain("<!doctype html>");
  });
});
