import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPrefs, savePrefs } from "./prefs.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-prefs-goal-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the auto-commit setting is saved with the other device prefs (A-055)", () => {
  it("saves autoCommit on and off, off unless the owner turns it on", async () => {
    const file = join(dir, "ui-prefs.json");
    expect((await readPrefs(file)).autoCommit).toBeUndefined();
    await savePrefs({ autoCommit: true }, file);
    expect((await readPrefs(file)).autoCommit).toBe(true);
    await savePrefs({ autoCommit: false }, file);
    expect((await readPrefs(file)).autoCommit).toBe(false);
  });

  it("ignores an autoCommit value that is not true or false", async () => {
    const file = join(dir, "ui-prefs.json");
    await savePrefs({ autoCommit: 1 as unknown as boolean }, file);
    expect((await readPrefs(file)).autoCommit).toBeUndefined();
  });
});

describe("the keep-going setting is saved with the other device prefs (A-028)", () => {
  it("saves goal on and off, and reads it back", async () => {
    const file = join(dir, "ui-prefs.json");
    await savePrefs({ goal: true }, file);
    expect((await readPrefs(file)).goal).toBe(true);
    await savePrefs({ goal: false }, file);
    expect((await readPrefs(file)).goal).toBe(false);
  });

  it("ignores a goal value that is not true or false", async () => {
    const file = join(dir, "ui-prefs.json");
    await savePrefs({ goal: "yes" as unknown as boolean }, file);
    expect((await readPrefs(file)).goal).toBeUndefined();
    expect(readFileSync(file, "utf8")).not.toContain("yes");
  });
});
