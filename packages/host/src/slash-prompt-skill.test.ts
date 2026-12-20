import { describe, expect, it } from "vitest";
import { skillSlashPrompt } from "./slash-prompt.js";

const skills = [{ name: "release-notes" }, { name: "db-migrate" }];

describe("a skill invoked by its slash name (A-073)", () => {
  it("turns /skill-name with a task into a prompt that loads that skill for the task", () => {
    const text = skillSlashPrompt("/release-notes v2.3 changes", skills);
    expect(text).toContain('Use the skill "release-notes"');
    expect(text).toContain("load_skill");
    expect(text).toContain("for this task: v2.3 changes");
  });

  it("without a task, the skill is followed as it is written", () => {
    expect(skillSlashPrompt("/db-migrate", skills)).toMatch(/follow it\.$/);
  });

  it("matches the name in any case, and names the skill as the folder names it", () => {
    expect(skillSlashPrompt("/Release-Notes", skills)).toContain('"release-notes"');
  });

  it("returns nothing for a name that is not a skill, or a prompt that is not a slash command", () => {
    expect(skillSlashPrompt("/unknown-thing", skills)).toBeNull();
    expect(skillSlashPrompt("release-notes please", skills)).toBeNull();
    expect(skillSlashPrompt("", skills)).toBeNull();
  });
});
