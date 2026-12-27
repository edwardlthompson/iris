import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { profileSummary } from "../www/profile-summary.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

const base = {
  id: "default",
  displayName: "",
  mirrorMode: "mirror",
  styleFingerprint: {
    formality: "casual",
    warmth: "neutral",
    profanityAllowed: false,
    pacing: "balanced",
  },
  roleAndLife: [],
  interactionStyle: [],
  codingGoals: [],
  repeatedPatterns: {},
  notes: [],
};
const profile = (over: Record<string, unknown>) => ({ ...base, ...over });
const sectionLines = (s: ReturnType<typeof profileSummary>, title: string) =>
  s.sections.find((x) => x.title === title)?.lines ?? [];

describe("the readable profile", () => {
  it("says Iris has not learned enough yet when there is nothing stored", () => {
    const s = profileSummary(profile({}));
    expect(s.intro).toContain("not learned enough");
    expect(s.sections).toEqual([]);
    expect(s.savedCount).toBe(0);
  });

  it("names the owner in the headline when a name is stored", () => {
    expect(profileSummary(profile({ displayName: "Edward" })).headline).toBe("Edward");
    expect(profileSummary(profile({})).headline).toBe("You");
  });

  it("describes how the owner writes, in plain sentences", () => {
    const lines = sectionLines(
      profileSummary(profile({ styleFingerprint: { ...base.styleFingerprint, pacing: "terse" } })),
      "How you work",
    );
    expect(lines).toContain("You write short messages and expect short, direct answers.");
  });

  it("reads the life context into a sentence about the owner, not the stored text", () => {
    const stored = "Please keep answers short for my kids.";
    const s = profileSummary(profile({ roleAndLife: [stored] }));
    expect(sectionLines(s, "Who you are")).toContain("You plan around family time.");
    expect(JSON.stringify(s)).not.toContain(stored);
  });

  it("says what the owner is building when a goal names Iris", () => {
    const lines = sectionLines(
      profileSummary(profile({ codingGoals: ["I am building Iris for my phone."] })),
      "What you are building",
    );
    expect(lines.some((l) => l.includes("Iris"))).toBe(true);
    expect(lines).toContain("You have described 1 app goal to Iris.");
  });

  it("lists only the routines seen at least twice, most frequent first, in plain words", () => {
    const lines = sectionLines(
      profileSummary(
        profile({ repeatedPatterns: { ship_release: 3, sync_devices: 2, morning_briefing: 1 } }),
      ),
      "Your routines",
    );
    expect(lines).toEqual([
      "You often come back to cutting and shipping releases, and keeping the phone and desktop apps in step.",
    ]);
  });

  it("gives the owner's warmth and blunt preferences a sentence each", () => {
    const lines = sectionLines(
      profileSummary(
        profile({
          styleFingerprint: {
            formality: "blunt",
            warmth: "bossy_subordinate",
            profanityAllowed: true,
            pacing: "detailed",
          },
        }),
      ),
      "How you work",
    );
    expect(lines).toContain("You want Iris to act first and talk less.");
    expect(lines).toContain("You want blunt answers without padding.");
    expect(lines).toContain("You are fine with casual profanity and banter.");
    expect(lines).toContain("You write detailed briefs and expect thorough answers.");
  });

  it("gives an avoid list only when the owner's pacing or warmth says there is something to avoid", () => {
    const terse = profileSummary(
      profile({ styleFingerprint: { ...base.styleFingerprint, pacing: "terse" } }),
    );
    expect(sectionLines(terse, "Avoid")).toEqual(["Don't pad short requests with long preambles."]);
    const bossy = profileSummary(
      profile({ styleFingerprint: { ...base.styleFingerprint, warmth: "bossy_subordinate" } }),
    );
    expect(sectionLines(bossy, "Avoid")).toEqual(["Don't pad replies with chatter."]);
    expect(
      profileSummary(profile({ roleAndLife: ["x"] })).sections.map((x) => x.title),
    ).not.toContain("Avoid");
  });

  it("counts every stored note, so the saved list can show how many it holds", () => {
    const s = profileSummary(
      profile({
        roleAndLife: ["a"],
        interactionStyle: ["b", "c"],
        codingGoals: ["d"],
        notes: ["e"],
      }),
    );
    expect(s.savedCount).toBe(5);
  });
});

describe("the profile sheet shows the readable profile first", () => {
  it("builds the summary with the sheet and keeps the saved notes in a collapsed list", () => {
    const src = readFileSync(join(www, "profile-sheet.js"), "utf8");
    expect(src).toContain('from "./profile-summary.js"');
    expect(src).toContain("<details");
    expect(src).toContain("What Iris has saved");
    expect(src.indexOf("profileSummary(")).toBeLessThan(src.indexOf("What Iris has saved"));
  });

  it("is in the service worker's precache list", () => {
    const sw = readFileSync(join(www, "sw.js"), "utf8");
    expect(sw).toContain('"./profile-summary.js"');
  });
});
