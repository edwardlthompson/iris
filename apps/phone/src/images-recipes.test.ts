import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const tab = readFileSync(join(www, "images-tab.js"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");

describe("the Images tab sends and hears the recipe messages", () => {
  it("asks for the recipe list when the tab opens, and sends run, save and remove from the tab", () => {
    expect(tab).toMatch(/send\(\{ type: "image_recipe_list" \}\)/);
    expect(tab).toMatch(/type: "image_recipe_run"/);
    expect(tab).toMatch(/type: "image_recipe_save"/);
    expect(tab).toMatch(/type: "image_recipe_remove"/);
  });

  it("handles each of the host's recipe replies", () => {
    for (const type of [
      "image_recipe_list",
      "image_recipe_saved",
      "image_recipe_removed",
      "image_recipe_step",
      "image_recipe_done",
    ]) {
      expect(tab).toContain(`msg.type === "${type}"`);
    }
  });

  it("gates Run recipe and the step choices with the model's rules", () => {
    expect(tab).toMatch(/canRunRecipe\(/);
    expect(tab).toMatch(/phoneStepOps\(\)/);
    expect(tab).toMatch(/recipeProblem\(/);
  });

  it("notifies when a recipe finishes, with the same fixed notice as a single image", () => {
    expect(boot).toMatch(/msg\.type === "image_recipe_done"/);
  });
});

describe("image error per-id handling", () => {
  it("stores the failure reason per image id when image_error carries an id", () => {
    expect(tab).toMatch(/msg\.type === "image_error" && msg\.id/);
    expect(tab).toMatch(/failed\.set\(msg\.id, msg\.reason/);
  });

  it("clears the failed entry on a tap, and asks the host for the sealed picture to open it", () => {
    expect(tab).toMatch(/failed\.delete\(r\.id\)/);
    expect(tab).toMatch(/revealPicture\(r\.id\)/);
    expect(tab).toMatch(/send\(\{ type: "image_get", id \}\)/);
  });

  it("shows the failure reason text, or a blurred 'Tap to reveal' card, never a loaded picture", () => {
    expect(tab).toMatch(/failReason \? esc\(failReason\) : "Tap to reveal"/);
  });

  it("does not set busy=false for per-image errors (only for generation errors without id)", () => {
    expect(tab).toMatch(/msg\.type === "image_error"\) \{\s*\/\/ Generation error/);
    expect(tab).toMatch(/busy = false;\s*error = errorLine\(msg\);/);
  });
});
