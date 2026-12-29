import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (name: string) => readFileSync(join(www, name), "utf8");

describe("the test release confetti lives in the main Settings menu", () => {
  it("is no longer in the My Profile sheet", () => {
    const profile = read("profile-sheet.js");
    expect(profile).not.toContain("Test Release Confetti");
    expect(profile).not.toContain("upTestCelebrate");
    expect(profile).not.toContain("onCelebrateTest");
  });

  it("lives in Diagnostics inside System & Data instead of floating loose at the top level", () => {
    const settings = read("settings-sheet.js");
    expect(settings).toContain(
      '["Test release confetti", "play release celebration now", "diagnostics"',
    );
    const top = settings.slice(settings.indexOf("export function showSettingsSheet"));
    const topBody = top.slice(0, top.indexOf("export function showSettingsGroup"));
    expect(topBody).not.toContain("test-confetti");
  });

  it("runs the same release celebration when the row is tapped", () => {
    const settings = read("settings-sheet.js");
    expect(settings).toMatch(/"test-confetti":\s*o\.onCelebrateTest/);
  });

  it("is wired from the phone's Settings opener, and no longer from the profile", () => {
    const boot = read("boot.js");
    expect(boot).toMatch(/showSettingsSheet\(\{[\s\S]*?onCelebrateTest:/);
    const profileRender = boot.slice(
      boot.indexOf("function renderUserProfileSheet"),
      boot.indexOf("function openUserProfileSheet"),
    );
    expect(profileRender).not.toContain("onCelebrateTest");
  });
});
