import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { discoverSkills } from "./skill-loader.js";

let root = "";
let home = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-skills-repo-"));
  home = mkdtempSync(join(tmpdir(), "iris-skills-home-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function writeSkill(folder: string, name: string, description: string): void {
  mkdirSync(join(folder, name), { recursive: true });
  writeFileSync(
    join(folder, name, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\n\nSteps for ${name}.\n`,
  );
}

describe("skills in .claude/skills are discovered (A-071)", () => {
  it("finds a SKILL.md package under the repo's .claude/skills folder", () => {
    writeSkill(join(root, ".claude", "skills"), "release-notes", "Write the release notes");
    const found = discoverSkills(root, home);
    expect(found.map((s) => s.name)).toContain("release-notes");
    expect(found.find((s) => s.name === "release-notes")?.description).toBe(
      "Write the release notes",
    );
  });

  it("still finds the folders it found before", () => {
    writeSkill(join(root, ".agents", "skills"), "agent-skill", "From agents");
    writeSkill(join(root, ".cursor", "skills"), "cursor-skill", "From cursor");
    const names = discoverSkills(root, home).map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["agent-skill", "cursor-skill"]));
  });
});
