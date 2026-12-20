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
    expect(parseDisabledTiers(["expensive", "nope"])).toEqual(["expensive"]);
    expect(parseDisabledTiers(["free", "savings", "balanced", "balanced", "expensive"])).toEqual(
      [],
    );
    expect(parseDisabledTiers("expensive")).toEqual([]);
  });

  it("snaps a switched-off tier to the nearest one that is on", () => {
    expect(snapTier("expensive", ["expensive"])).toBe("balanced");
    expect(snapTier("expensive", ["expensive", "balanced"])).toBe("savings");
    expect(snapTier("savings", ["savings"])).toBe("free");
    expect(snapTier("savings", ["free", "savings"])).toBe("balanced");
    expect(snapTier("balanced", [])).toBe("balanced");
  });

  it("never escalates into a switched-off tier", () => {
    const up = shiftTier({
      floor: "savings",
      current: "balanced",
      failuresOnTier: 1,
      repo: calm,
      disabled: ["expensive"],
    });
    expect(up).toMatchObject({ tier: "balanced", move: "hold" });
    const skip = shiftTier({
      floor: "savings",
      current: "balanced",
      failuresOnTier: 1,
      repo: calm,
      disabled: ["balanced"],
    });
    expect(skip).toMatchObject({ tier: "expensive", move: "up" });
  });

  it("steps down past a switched-off tier", () => {
    const down = shiftTier({
      floor: "savings",
      current: "expensive",
      failuresOnTier: 0,
      repo: calm,
      disabled: ["balanced"],
    });
    expect(down).toMatchObject({ tier: "savings", move: "down" });
  });
});

describe("tier checklist: routing", () => {
  it("a named Expensive with Max switched off picks no Max model", () => {
    const r = routePrompt({
      text: BIG_PROMPT,
      preset: "expensive",
      quota: FULL,
      disabledTiers: ["expensive"],
    });
    expect(r.preset).toBe("balanced");
    expect(r.pick.level).not.toBe("expensive");
    expect(r.note).toContain("Expensive is switched off");
  });

  it("Auto never picks from a switched-off tier, even on a hard prompt", () => {
    const off = ["expensive", "balanced"] as const;
    const r = routePrompt({ text: BIG_PROMPT, preset: "auto", quota: FULL, disabledTiers: off });
    expect(off).not.toContain(r.pick.level);
    expect(["savings", "balanced"]).toContain(r.preset);
  });

  it("with nothing switched off, Max still routes to Max", () => {
    const r = routePrompt({ text: BIG_PROMPT, preset: "expensive", quota: FULL });
    expect(r.preset).toBe("expensive");
    expect(ladderInventory(FULL).find((m) => m.id === r.pick.id)?.level).toBe("expensive");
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
    await savePrefs({ disabledTiers: ["expensive"] }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual(["expensive"]);
    await savePrefs({ preset: "auto" }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual(["expensive"]);
    await savePrefs({ disabledTiers: [] }, file);
    expect((await readPrefs(file)).disabledTiers).toEqual([]);
  });

  it("saves a list and a preset written under the old names as their new tiers", async () => {
    await savePrefs({ disabledTiers: ["max", "performance"], preset: "max" }, file);
    const saved = await readPrefs(file);
    expect(saved.disabledTiers).toEqual(["balanced", "expensive"]);
    expect(saved.preset).toBe("expensive");
  });

  it("will not save a list that switches every tier off", async () => {
    await savePrefs(
      { disabledTiers: ["free", "savings", "balanced", "balanced", "expensive"] },
      file,
    );
    expect((await readPrefs(file)).disabledTiers).toEqual([]);
  });
});
