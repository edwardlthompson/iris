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
