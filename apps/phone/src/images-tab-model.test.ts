import { describe, expect, it } from "vitest";
import {
  canGenerate,
  emptyStateText,
  engineChoices,
  errorLine,
  isBlurred,
  modeBadge,
  measurePlanText,
  progressPercent,
  receiptLines,
  canRunRecipe,
  phoneStepOps,
  recipeChoices,
  recipeDoneNote,
  recipeProblem,
  recipeStepNote,
  stepLabel,
} from "../www/images-tab-model.js";
import { imageNoticeBody } from "../www/notify-text.js";

const state = {
  unrestricted: false,
  engines: [
    { id: "cloud-x", kind: "cloud", health: "healthy", priceUsd: 0.04 },
    { id: "comfyui", kind: "local", health: "healthy", priceUsd: 0 },
    { id: "a1111", kind: "local", health: "down", priceUsd: 0 },
  ],
};

describe("images tab model", () => {
  it("lists Auto first, then this computer, then cloud, and leaves out engines that are down", () => {
    const choices = engineChoices(state);
    expect(choices.map((c) => c.id)).toEqual(["auto", "comfyui", "cloud-x"]);
    expect(choices[1]?.detail).toBe("This computer · free");
    expect(choices[2]?.detail).toBe("Cloud · $0.04 an image");

    const labeled = engineChoices({
      engines: [
        { id: "comfyui", kind: "local", health: "healthy", priceUsd: 0, censored: true },
        {
          id: "venice-lustify-v8",
          kind: "cloud",
          health: "healthy",
          priceUsd: 0.01,
          censored: false,
        },
      ],
    });
    expect(labeled[1]?.detail).toBe("Censored · This computer · free");
    expect(labeled[2]?.detail).toBe("Uncensored · Cloud · $0.01 an image");
  });

  it("shows the empty state and blocks Generate when no engine answers", () => {
    const none = { engines: [] };
    expect(emptyStateText(none)).toMatch(/No image engine found/);
    expect(canGenerate(none, "a fox", false)).toBe(false);
    expect(emptyStateText(state)).toBe("");
  });

  it("allows Generate only with a prompt, an engine and nothing running", () => {
    expect(canGenerate(state, "a fox", false)).toBe(true);
    expect(canGenerate(state, "   ", false)).toBe(false);
    expect(canGenerate(state, "a fox", true)).toBe(false);
  });

  it("shows the badge only while Unrestricted is on", () => {
    expect(modeBadge(state)).toBeNull();
    expect(modeBadge({ ...state, unrestricted: true })).toBe("Unrestricted");
  });

  it("blurs Unrestricted images until tapped, never Safe ones", () => {
    const revealed = new Set<string>();
    expect(isBlurred({ id: "a", contentMode: "unrestricted" }, revealed)).toBe(true);
    revealed.add("a");
    expect(isBlurred({ id: "a", contentMode: "unrestricted" }, revealed)).toBe(false);
    expect(isBlurred({ id: "b", contentMode: "safe" }, new Set())).toBe(false);
  });

  it("writes the receipt with the exact 'Sent as' text", () => {
    const lines = receiptLines({
      engineId: "comfyui",
      model: "sdxl",
      width: 1024,
      height: 1024,
      steps: 20,
      seed: null,
      seconds: 12.34,
      costUsd: 0,
      sentPrompt: "a fox, (snow:1.3)",
    });
    expect(lines).toContain("Sent as: a fox, (snow:1.3)");
    expect(lines).toContain("Seed: not reported");
    expect(lines).toContain("Time: 12.3s · Cost: free");
  });

  it("names the reason for an error and marks a blocked prompt as not made", () => {
    expect(errorLine({ kind: "blocked", reason: "Never made." })).toBe("Not made: Never made.");
    expect(errorLine({ reason: "comfyui answered 500" })).toBe("comfyui answered 500");
    expect(errorLine(null)).toBe("The image could not be made.");
  });

  it("says what measuring costs before it runs", () => {
    expect(
      measurePlanText({ engines: [{ images: 3 }], totalCostUsd: 0, priceUnknown: false }),
    ).toBe("Measure 1 engine, 3 images each. Cost: free.");
    expect(
      measurePlanText({
        engines: [{ images: 3 }, { images: 3 }],
        totalCostUsd: 0.12,
        priceUnknown: true,
      }),
    ).toContain("about $0.12 or more (a price is unknown)");
    expect(measurePlanText({ engines: [], totalCostUsd: 0, priceUnknown: false })).toBe(
      "No engine to measure.",
    );
  });

  it("computes progress safely", () => {
    expect(progressPercent({ step: 5, of: 20 })).toBe(25);
    expect(progressPercent({ step: 0, of: 0 })).toBe(0);
    expect(progressPercent(null)).toBe(0);
  });

  it("uses the same words for every image notice, with no prompt or mode in them", () => {
    expect(imageNoticeBody()).toBe("Image ready");
  });
});

describe("recipes in the images tab model", () => {
  const recipes = [
    {
      id: "r1",
      name: "draft then upscale",
      steps: [
        { op: "generate", engine: "fast" },
        { op: "upscale", engine: "big" },
      ],
    },
    { id: "r2", name: "plain", steps: [{ op: "generate", engine: "auto" }] },
  ];

  it("lists recipes by name with their step count, and keeps each id", () => {
    expect(recipeChoices(recipes)).toEqual([
      { id: "r1", label: "draft then upscale (2 steps)" },
      { id: "r2", label: "plain (1 step)" },
    ]);
    expect(recipeChoices([])).toEqual([]);
  });

  it("names one step in words: what it does and where it runs", () => {
    expect(stepLabel({ op: "upscale", engine: "big" })).toBe("Upscale on big");
    expect(stepLabel({ op: "generate", engine: "auto" })).toBe("Generate on auto");
    expect(stepLabel({ op: "img2img", engine: "fast" })).toBe("Img2img on fast");
  });

  it("refuses a draft that is empty, or does not start by making a picture", () => {
    expect(recipeProblem([])).toMatch(/Add at least one step/);
    expect(recipeProblem([{ op: "upscale", engine: "big" }])).toMatch(/Start with Generate/);
    expect(
      recipeProblem([
        { op: "generate", engine: "auto" },
        { op: "upscale", engine: "big" },
      ]),
    ).toBeNull();
  });

  it("refuses a draft over the eight-step limit the host enforces", () => {
    const nine = Array.from({ length: 9 }, () => ({ op: "generate", engine: "auto" }));
    expect(recipeProblem(nine)).toMatch(/at most 8 steps/);
  });

  it("offers only the steps the phone can set up, with no inpaint, since it cannot paint a mask", () => {
    expect(phoneStepOps()).toEqual(["generate", "img2img", "upscale"]);
  });

  it("allows Run recipe only with a recipe, a prompt, an engine and nothing running", () => {
    expect(canRunRecipe("r1", "a fox", false, state)).toBe(true);
    expect(canRunRecipe("", "a fox", false, state)).toBe(false);
    expect(canRunRecipe("r1", "   ", false, state)).toBe(false);
    expect(canRunRecipe("r1", "a fox", true, state)).toBe(false);
    expect(canRunRecipe("r1", "a fox", false, { engines: [] })).toBe(false);
  });

  it("says which step is running, and how many there are", () => {
    expect(recipeStepNote({ index: 0, of: 2, engine: "fast" })).toBe("Step 1 of 2 on fast.");
  });

  it("says how many images a recipe made", () => {
    expect(recipeDoneNote({ receipts: [{}] })).toBe("Recipe finished: 1 image.");
    expect(recipeDoneNote({ receipts: [{}, {}] })).toBe("Recipe finished: 2 images.");
  });
});
