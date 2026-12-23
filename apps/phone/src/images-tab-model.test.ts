import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  batchCountFromInput,
  canGenerate,
  emptyStateText,
  engineChoices,
  errorLine,
  errorHint,
  isGenerateShortcut,
  modeBadge,
  measurePlanText,
  progressDetail,
  progressPercent,
  receiptLines,
  canRunRecipe,
  phoneStepOps,
  recipeChoices,
  recipeDoneNote,
  recipeProblem,
  recipeStepNote,
  stepLabel,
  studioRequestFields,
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

  it("never blurs an image: Unrestricted pictures show at once, like Safe ones", () => {
    const read = (...parts) =>
      readFileSync(new URL(`../www/${parts.join("/")}`, import.meta.url), "utf8");
    expect(read("images-tab.js")).not.toMatch(/blurred until tapped|imgBlur|isBlurred/);
    expect(read("css", "images-tab.css")).not.toMatch(/imgBlur/);
    expect(read("images-tab-model.js")).not.toMatch(/isBlurred/);
  });

  it("lists every engine and model in Unrestricted mode too: the picker hides nothing", () => {
    const choices = engineChoices({
      unrestricted: true,
      engines: [
        { id: "comfyui", kind: "local", health: "healthy", priceUsd: 0, censored: true },
        {
          id: "venice-gpt-image-2",
          kind: "cloud",
          health: "healthy",
          priceUsd: 0.27,
          censored: true,
        },
      ],
      models: [{ id: "lustify", label: "Lustify", detail: "Uncensored", censored: true }],
    });
    expect(choices.map((c) => c.id)).toEqual(["auto", "comfyui", "venice-gpt-image-2", "lustify"]);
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
    expect(errorLine({ reason: "CUDA out of memory. Tried to allocate 2.00 GiB" })).toBe(
      "Not enough video memory for this image. Close other apps that use the graphics card or raise the pagefile, then try again.",
    );
  });

  it("maps memory failures to a fix hint, and leaves other errors alone", () => {
    expect(errorHint("torch.OutOfMemoryError: CUDA out of memory")).toMatch(/video memory/);
    expect(errorHint("Not enough memory to load the model")).toMatch(/video memory/);
    expect(errorHint("comfyui answered 500")).toBeNull();
    expect(errorHint("")).toBeNull();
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
    expect(progressDetail({ step: 5, of: 20 }, 10000, 22000)).toBe(
      "Step 5 of 20 · 12s elapsed · about 36s left",
    );
    expect(progressDetail({ step: 0, of: 20 }, 10000, 12000)).toBe("Step 0 of 20");
    expect(progressDetail({ step: 5, of: 20 }, null, 22000)).toBe("Step 5 of 20");
    expect(progressDetail({ step: 20, of: 20 }, 0, 90000)).toBe("Step 20 of 20 · 1m 30s elapsed");
    expect(progressDetail(null, 0, 1000)).toBe("");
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

describe("batchCountFromInput", () => {
  it("reads the batch count the user picked, one to four", () => {
    expect(batchCountFromInput("1")).toBe(1);
    expect(batchCountFromInput("3")).toBe(3);
    expect(batchCountFromInput("4")).toBe(4);
  });

  it("keeps the count in range and falls back to one for anything else", () => {
    expect(batchCountFromInput("9")).toBe(4);
    expect(batchCountFromInput("0")).toBe(1);
    expect(batchCountFromInput("-2")).toBe(1);
    expect(batchCountFromInput("")).toBe(1);
    expect(batchCountFromInput(undefined)).toBe(1);
    expect(batchCountFromInput("many")).toBe(1);
  });
});

describe("isGenerateShortcut", () => {
  const key = (extra: Record<string, boolean | string>) => ({
    key: "Enter",
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...extra,
  });
  it("fires on Ctrl+Enter and on Cmd+Enter", () => {
    expect(isGenerateShortcut(key({ ctrlKey: true }))).toBe(true);
    expect(isGenerateShortcut(key({ metaKey: true }))).toBe(true);
  });
  it("ignores a plain Enter, which keeps its new-line job, and other chords", () => {
    expect(isGenerateShortcut(key({}))).toBe(false);
    expect(isGenerateShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isGenerateShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isGenerateShortcut(key({ ctrlKey: true, key: "a" }))).toBe(false);
  });
});

describe("studioRequestFields", () => {
  it("sends a seed and a negative prompt the user set", () => {
    expect(studioRequestFields("42", "blurry, extra fingers")).toEqual({
      seed: 42,
      negativePrompt: "blurry, extra fingers",
    });
  });

  it("leaves both out when the seed is random or blank and the prompt is empty", () => {
    expect(studioRequestFields("-1", "")).toEqual({});
    expect(studioRequestFields("", "   ")).toEqual({});
    expect(studioRequestFields(undefined, undefined)).toEqual({});
  });

  it("keeps seed zero and drops a seed that is not a whole number", () => {
    expect(studioRequestFields("0", "")).toEqual({ seed: 0 });
    expect(studioRequestFields("many", "")).toEqual({});
  });
});

describe("engine speed and cost in the picker (#46)", () => {
  const eng = {
    engines: [
      { id: "comfyui", kind: "local", health: "healthy", priceUsd: 0 },
      { id: "cloud-x", kind: "cloud", health: "healthy", priceUsd: 0.04 },
    ],
  };
  const runs = [
    { engineId: "comfyui", seconds: 10 },
    { engineId: "comfyui", seconds: 14 },
    { engineId: "cloud-x", seconds: 3.2 },
  ];

  it("adds measured speed from this phone's runs and keeps cost", async () => {
    const { engineChoices, averageSeconds, speedText } = await import("../www/images-tab-model.js");
    expect(averageSeconds("comfyui", runs)).toBe(12);
    expect(averageSeconds("nobody", runs)).toBeNull();
    expect(speedText("comfyui", runs)).toBe("about 12 s an image (2 runs)");
    expect(speedText("cloud-x", runs)).toBe("about 3.2 s an image (1 run)");
    expect(speedText("cloud-y", runs)).toBe("speed not measured yet");
    const choices = engineChoices(eng, runs);
    expect(choices[1]?.detail).toBe("This computer · free · about 12 s an image (2 runs)");
    expect(choices[2]?.detail).toBe("Cloud · $0.04 an image · about 3.2 s an image (1 run)");
  });

  it("leaves the picker text as before when no run history is passed", async () => {
    const { engineChoices } = await import("../www/images-tab-model.js");
    expect(engineChoices(eng)[1]?.detail).toBe("This computer · free");
  });
});

describe("ComfyUI health line (#41)", () => {
  it("shows connection state and the latest ComfyUI run time, and says when ComfyUI is not running", async () => {
    const { comfyHealthLine } = await import("../www/images-tab-model.js");
    const up = { engines: [{ id: "comfyui", kind: "local", health: "healthy", priceUsd: 0 }] };
    const receipts = [
      { engineId: "cloud-x", seconds: 2 },
      { engineId: "comfyui", seconds: 12.34 },
      { engineId: "comfyui", seconds: 30 },
    ];
    expect(comfyHealthLine(up, receipts)).toBe("ComfyUI: connected · last run 12.3 s");
    expect(comfyHealthLine(up, [])).toBe("ComfyUI: connected · no run yet on this phone");
    expect(
      comfyHealthLine({ engines: [{ id: "comfyui", kind: "local", health: "down" }] }, []),
    ).toBe("ComfyUI: not answering");
    expect(comfyHealthLine({ engines: [] }, receipts)).toBe(
      "ComfyUI: not running on this computer",
    );
  });
});
