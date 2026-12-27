import { describe, expect, it } from "vitest";
import { localParamsB } from "../www/ladder-build.js";

// The local list sizes a model from its published parameter count. These two rows had none in the snapshot, so the
// count comes from the override table, set from the Hugging Face safetensors totals (read 2026-12-26).
describe("local rows whose parameter count was missing", () => {
  it("DeepSeek V4.1 Flash 1214 gets its published 763.21B count", () => {
    expect(
      localParamsB(
        new Map(),
        "deepseek-ai/DeepSeek-V4.1-Flash-1214",
        "DeepSeek: DeepSeek V4.1 Flash 1214",
      ),
    ).toBe(763.21);
  });

  it("Meta Muse Glimmer 1.5 gets its published 29.78B count", () => {
    expect(
      localParamsB(new Map(), "meta-models/Muse-Glimmer-1.5-30B", "Meta: Muse Glimmer 1.5"),
    ).toBe(29.78);
  });

  it("a count from the dataset still wins over the override table", () => {
    const fromData = new Map([["meta-models/Muse-Glimmer-1.5-30B", 30]]);
    expect(
      localParamsB(fromData, "meta-models/Muse-Glimmer-1.5-30B", "Meta: Muse Glimmer 1.5"),
    ).toBe(30);
  });
});
