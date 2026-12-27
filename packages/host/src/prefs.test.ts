import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseLegOrder, readPrefs, resetLegOrder, savePrefs } from "./prefs.js";
import { DEFAULT_SOURCE_ORDER } from "./route-source.js";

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
    await savePrefs({ preset: "expensive", leg: "cursor" }, file);
    await savePrefs({ approval: "ultra" }, file);
    expect(await readPrefs(file)).toMatchObject({
      preset: "expensive",
      leg: "cursor",
      approval: "ultra",
    });
  });

  it("refuses to overwrite a file it cannot read, and leaves the file as it was", async () => {
    writeFileSync(file, "{not json");
    await expect(savePrefs({ approval: "auto" }, file)).rejects.toThrow(/not valid JSON/);
    expect(readFileSync(file, "utf8")).toBe("{not json");
  });

  it("refuses a file that holds a list rather than settings", async () => {
    writeFileSync(file, "[1,2]");
    await expect(savePrefs({ approval: "auto" }, file)).rejects.toThrow(/settings object/);
    expect(readFileSync(file, "utf8")).toBe("[1,2]");
  });

  it("reads an unreadable file as no prefs, so a read never fails", async () => {
    writeFileSync(file, "{not json");
    expect(await readPrefs(file)).toEqual({});
  });

  it("saves in one step, with no temporary file left beside it", async () => {
    await savePrefs({ approval: "auto" }, file);
    expect(readdirSync(dir)).toEqual(["ui-prefs.json"]);
  });

  it("uses IRIS_HOME for the default file", async () => {
    const saved = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      await savePrefs({ approval: "ultra" });
      expect(readFileSync(join(dir, "ui-prefs.json"), "utf8")).toContain('"approval":"ultra"');
    } finally {
      if (saved === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = saved;
    }
  });

  it("round-trips legOrder, drops unknown source ids, falls back to default when empty, and resets cleanly (S90-02)", async () => {
    await savePrefs(
      { legOrder: ["vendor:google", "bogus:x", "leg:claude", "vendor:google"] },
      file,
    );
    expect((await readPrefs(file)).legOrder).toEqual(["vendor:google", "leg:claude"]);
    expect(parseLegOrder((await readPrefs(file)).legOrder)).toEqual([
      "vendor:google",
      "leg:claude",
    ]);

    await savePrefs({ legOrder: [] }, file);
    expect((await readPrefs(file)).legOrder).toBeUndefined();
    expect(parseLegOrder((await readPrefs(file)).legOrder)).toEqual([...DEFAULT_SOURCE_ORDER]);

    await savePrefs(
      { approval: "auto", legOrder: ["vendor:anthropic", "pool"], legOrderAuto: false },
      file,
    );
    expect((await readPrefs(file)).legOrderAuto).toBe(false);
    await savePrefs({ legOrderAuto: true }, file);
    expect((await readPrefs(file)).legOrderAuto).toBe(true);
    await resetLegOrder(file);
    const after = await readPrefs(file);
    expect(after.approval).toBe("auto");
    expect(after.legOrder).toBeUndefined();
    expect(after.legOrderAuto).toBe(true);
  });

  it("refuses to overwrite an unreadable ui-prefs.json when saving or resetting legOrder (S90-02)", async () => {
    writeFileSync(file, "{corrupt");
    await expect(savePrefs({ legOrder: ["vendor:google"] }, file)).rejects.toThrow(
      /not valid JSON/,
    );
    await expect(resetLegOrder(file)).rejects.toThrow(/not valid JSON/);
    expect(readFileSync(file, "utf8")).toBe("{corrupt");
  });
});
