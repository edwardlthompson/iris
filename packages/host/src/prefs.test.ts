import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPrefs, savePrefs } from "./prefs.js";

describe("UI prefs", () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-prefs-"));
    file = join(dir, "ui-prefs.json");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps the approval level the phone chose", async () => {
    await savePrefs({ approval: "auto" }, file);
    expect((await readPrefs(file)).approval).toBe("auto");
  });

  it("ignores an approval level that is not on the ladder", async () => {
    await savePrefs({ approval: "auto" }, file);
    await savePrefs({ approval: "yolo" }, file);
    expect((await readPrefs(file)).approval).toBe("auto");
  });

  it("keeps the other prefs when only the approval level changes", async () => {
    await savePrefs({ preset: "max", leg: "cursor" }, file);
    await savePrefs({ approval: "ultra" }, file);
    expect(await readPrefs(file)).toMatchObject({
      preset: "max",
      leg: "cursor",
      approval: "ultra",
    });
  });
});
