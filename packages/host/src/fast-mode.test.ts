import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fastVariantOf } from "./pool-models.js";
import { readPrefs, savePrefs } from "./prefs.js";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-fast-mode-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe("fast mode picks a model's fast variant when the model list has one (A-098)", () => {
  it("maps a model to its fast variant when the list has one", () => {
    expect(fastVariantOf("venice/claude-opus-5-5")).toBe("venice/claude-opus-5-5-fast");
  });

  it("leaves a model alone when it has no fast variant, is already fast, or is not listed", () => {
    expect(fastVariantOf("venice/claude-sonnet-5-5")).toBeNull();
    expect(fastVariantOf("venice/claude-opus-5-5-fast")).toBeNull();
    expect(fastVariantOf("venice/not-a-model")).toBeNull();
  });

  it("saves the fast setting with the other device prefs, off unless the owner turns it on", async () => {
    const file = join(dir, "ui-prefs.json");
    expect((await readPrefs(file)).fast).toBeUndefined();
    await savePrefs({ fast: true }, file);
    expect((await readPrefs(file)).fast).toBe(true);
    await savePrefs({ fast: false }, file);
    expect((await readPrefs(file)).fast).toBe(false);
  });
});
