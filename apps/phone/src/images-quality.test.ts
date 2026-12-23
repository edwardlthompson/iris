import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  QUALITY_CHOICES,
  qualityFromControl,
  qualityOptionsHtml,
} from "../www/images-tab-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("Media tab quality choice", () => {
  it("offers the engine default, then Low, Medium and High", () => {
    expect(QUALITY_CHOICES.map(([value]) => value)).toEqual(["", "low", "medium", "high"]);
  });

  it("selects the saved quality, or the engine default when none is saved", () => {
    expect(qualityOptionsHtml("medium")).toContain('<option value="medium" selected>');
    expect(qualityOptionsHtml("medium")).not.toContain('<option value="high" selected>');
    expect(qualityOptionsHtml(null)).toContain('<option value="" selected>');
    expect(qualityOptionsHtml(undefined)).toContain('<option value="" selected>');
  });

  it("turns the control's value into what to send, with the engine default as null", () => {
    expect(qualityFromControl("high")).toBe("high");
    expect(qualityFromControl("low")).toBe("low");
    expect(qualityFromControl("")).toBeNull();
    expect(qualityFromControl("ultra")).toBeNull();
  });

  it("the Image settings sheet shows the Quality control and sends the choice to the host", () => {
    const tab = readFileSync(join(www, "images-tab.js"), "utf8");
    expect(tab).toContain('id="imgQuality"');
    expect(tab).toContain("qualityOptionsHtml(state?.quality)");
    expect(tab).toMatch(/type: "image_settings", quality: qualityFromControl\(/);
  });
});
