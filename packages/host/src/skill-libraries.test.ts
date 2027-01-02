import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SKILL_LIBRARY_CAP,
  discoverSkills,
  listAllSkillsWithShadowing,
  listSkillResources,
  readSkillLibraries,
  readSkillResource,
  setSkillDisabled,
} from "./skill-loader.js";

function writeSkill(root: string, folder: string, name: string, description: string): void {
  const dir = join(root, folder);
  mkdirSync(join(dir, "references"), { recursive: true });
  writeFileSync(
    join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\n\nBody of ${name}.\n`,
    "utf8",
  );
  writeFileSync(join(dir, "references", "notes.md"), "Reference notes.\n", "utf8");
}

describe("shared skill libraries (STR-12)", () => {
  let base: string;
  let home: string;
  let repo: string;
  let lib: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "iris-libs-"));
    home = join(base, "home");
    repo = join(base, "repo");
    lib = join(base, "shared-skills");
    mkdirSync(home, { recursive: true });
    mkdirSync(repo, { recursive: true });
    mkdirSync(lib, { recursive: true });
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  const configure = (value: unknown): void => {
    writeFileSync(join(home, "skill-libraries.json"), JSON.stringify(value), "utf8");
  };

  it("reads no libraries when there is no config file", () => {
    expect(readSkillLibraries(home)).toEqual([]);
  });

  it("finds a skill in a configured library, with the library as its source", () => {
    writeSkill(lib, "deploy-notes", "deploy-notes", "How the team deploys");
    configure([{ name: "team", path: lib }]);
    const skill = discoverSkills(repo, home).find((s) => s.name === "deploy-notes");
    expect(skill?.source).toBe("library");
    expect(skill?.description).toBe("How the team deploys");
    expect(readSkillLibraries(home)).toEqual([{ name: "team", path: lib }]);
  });

  it("uses the folder name as the label when an entry gives only a path", () => {
    configure([lib]);
    expect(readSkillLibraries(home)).toEqual([{ name: "shared-skills", path: lib }]);
  });

  it("ranks a local skill above a library skill with the same name", () => {
    writeSkill(lib, "review", "review", "Shared review steps");
    writeSkill(join(repo, ".claude", "skills"), "review", "review", "Local review steps");
    configure([lib]);
    const matches = listAllSkillsWithShadowing(repo, home).filter((s) => s.name === "review");
    expect(matches).toHaveLength(1);
    expect(matches[0]?.source).toBe("claude");
    expect(matches[0]?.description).toBe("Local review steps");
    expect(matches[0]?.shadows?.[0]?.startsWith("library:")).toBe(true);
  });

  it("leaves out bad entries and keeps the good ones", () => {
    writeSkill(lib, "good", "good", "Fine");
    configure([lib, lib, join(base, "not-here"), "relative-skills", 42, { path: 7 }, null]);
    expect(readSkillLibraries(home)).toEqual([{ name: "shared-skills", path: lib }]);
    expect(discoverSkills(repo, home).map((s) => s.name)).toContain("good");
  });

  it("reads nothing from a corrupt file or one that is not a list", () => {
    writeFileSync(join(home, "skill-libraries.json"), "{not json", "utf8");
    expect(readSkillLibraries(home)).toEqual([]);
    configure({ path: lib });
    expect(readSkillLibraries(home)).toEqual([]);
  });

  it("reads at most the cap", () => {
    const folders: string[] = [];
    for (let i = 0; i < SKILL_LIBRARY_CAP + 2; i += 1) {
      const dir = join(base, `lib-${i}`);
      mkdirSync(dir, { recursive: true });
      folders.push(dir);
    }
    configure(folders);
    expect(readSkillLibraries(home)).toHaveLength(SKILL_LIBRARY_CAP);
  });

  it("does not offer a disabled library skill", () => {
    writeSkill(lib, "draft", "draft", "Not ready");
    configure([lib]);
    setSkillDisabled("draft", true, home);
    expect(discoverSkills(repo, home).some((s) => s.name === "draft")).toBe(false);
  });

  it("reads a library skill's reference file, and refuses a path that leaves the package", () => {
    writeSkill(lib, "reference-pack", "reference-pack", "Has references");
    configure([lib]);
    expect(listSkillResources("reference-pack", repo, home)).toContain("references/notes.md");
    expect(readSkillResource("reference-pack", "references/notes.md", repo, home)).toEqual({
      ok: true,
      relPath: "references/notes.md",
      content: "Reference notes.\n",
    });
    const escape = readSkillResource("reference-pack", "../../repo/secret.txt", repo, home);
    expect(escape.ok).toBe(false);
  });
});
