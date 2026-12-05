import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ladderInventory } from "./model-ladder.js";
import { readPrefs, savePrefs } from "./prefs.js";
import { routePrompt, type QuotaInput } from "./route-prompt.js";
import { parseDisabledTiers, shiftTier, snapTier } from "./tier-shift.js";

const FULL: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};
const calm = { diffLines: 10, diffFileCount: 1, files: ["a.ts"] };
const BIG_PROMPT = "refactor the entire authentication architecture and migrate all packages";

describe("tier checklist: pure helpers", () => {
  it("parses only known tiers and refuses to switch every tier off", () => {
    expect(parseDisabledTiers(["max", "nope"])).toEqual(["max"]);
    expect(parseDisabledTiers(["savings", "balanced", "performance", "max"])).toEqual([]);
    expect(parseDisabledTiers("max")).toEqual([]);
  });

  it("snaps a switched-off tier to the nearest one that is on", () => {
    expect(snapTier("max", ["max"])).toBe("performance");
    expect(snapTier("max", ["max", "performance"])).toBe("balanced");
    expect(snapTier("savings", ["savings"])).toBe("balanced");
    expect(snapTier("balanced", [])).toBe("balanced");
  });

  it("never escalates into a switched-off tier", () => {
    const up = shiftTier({
      floor: "savings",
      current: "performance",
      failuresOnTier: 1,
      repo: calm,
      disabled: ["max"],
    });
    expect(up).toMatchObject({ tier: "performance", move: "hold" });
    const skip = shiftTier({
      floor: "savings",
      current: "balanced",
      failuresOnTier: 1,
      repo: calm,
      disabled: ["performance"],
    });
    expect(skip).toMatchObject({ tier: "max", move: "up" });
  });

  it("steps down past a switched-off tier", () => {
    const down = shiftTier({
      floor: "savings",
      current: "max",
      failuresOnTier: 0,
      repo: calm,
      disabled: ["performance"],
    });
    expect(down).toMatchObject({ tier: "balanced", move: "down" });
  });
});

describe("tier checklist: routing", () => {
  it("a named Max with Max switched off picks no Max model", () => {
    const r = routePrompt({ text: BIG_PROMPT, preset: "max", quota: FULL, disabledTiers: ["max"] });
    expect(r.preset).toBe("performance");
    expect(r.pick.level).not.toBe("max");
    expect(r.note).toContain("Max is switched off");
  });

  it("Auto never picks from a switched-off tier, even on a hard prompt", () => {
    const off = ["max", "performance"] as const;
    const r = routePrompt({ text: BIG_PROMPT, preset: "auto", quota: FULL, disabledTiers: off });
    expect(off).not.toContain(r.pick.level);
    expect(["savings", "balanced"]).toContain(r.preset);
  });

  it("with nothing switched off, Max still routes to Max", () => {
    const r = routePrompt({ text: BIG_PROMPT, preset: "max", quota: FULL });
    expect(r.preset).toBe("max");
    expect(ladderInventory(FULL).find((m) => m.id === r.pick.id)?.level).toBe("max");
  });
});

describe("tier checklist: saved prefs", () => {
  let dir: string;
  let file: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-tiers-"));
    file = join(dir, "ui-prefs.json");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("saves the list, replaces it whole, and keeps it when another pref changes", async () => {
    await savePrefs({ disabledTiers: ["max"] }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual(["max"]);
    await savePrefs({ preset: "auto" }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual(["max"]);
    await savePrefs({ disabledTiers: [] }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual([]);
  });

  it("will not save a list that switches every tier off", async () => {
    await savePrefs({ disabledTiers: ["savings", "balanced", "performance", "max"] }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual([]);
  });
});
