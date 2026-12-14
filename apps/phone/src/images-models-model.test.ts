import { describe, expect, it } from "vitest";
import {
  downloadPercent,
  engineStatusText,
  folderText,
  gigabytesText,
  modelRowView,
} from "../www/images-models-model.js";

const GIB = 1024 ** 3;

/** A host model row for the Models sheet, as image-service sends it. */
const row = (over: Record<string, unknown> = {}) => ({
  id: "sd15",
  label: "Stable Diffusion 1.5",
  fileName: "v1-5-pruned-emaonly.safetensors",
  bytes: 4265146304,
  license: "CreativeML OpenRAIL-M",
  state: "missing",
  haveBytes: 0,
  needBytes: 4265146304,
  freeBytes: 9 * GIB,
  canInstall: true,
  reason: null,
  seenByEngine: false,
  ...over,
});

describe("Image models sheet rules", () => {
  it("offers Install for a model that fits, with its size and licence", () => {
    const view = modelRowView(row(), null, []);
    expect(view).toMatchObject({ action: "install", actionLabel: "Install", enabled: true });
    expect(view.detail).toMatch(/3\.97 GB/);
    expect(view.detail).toMatch(/CreativeML OpenRAIL-M/);
  });

  it("turns Install off and shows the host's reason when the disk is too full", () => {
    const reason = "Not enough free space: v1-5-pruned-emaonly.safetensors needs 3.97 GB.";
    const view = modelRowView(row({ canInstall: false, reason }), null, []);
    expect(view).toMatchObject({ action: "install", enabled: false, reason });
  });

  it("offers Resume for a partly downloaded model", () => {
    const view = modelRowView(row({ state: "partial", haveBytes: GIB }), null, []);
    expect(view).toMatchObject({ actionLabel: "Resume", enabled: true });
    expect(view.detail).toMatch(/Partly downloaded: 1\.00 GB of 3\.97 GB/);
  });

  it("offers a test image once a local engine lists the installed model", () => {
    const engines = [
      { id: "comfyui", health: "healthy", models: ["v1-5-pruned-emaonly.safetensors"] },
    ];
    const view = modelRowView(row({ state: "installed", seenByEngine: true }), null, engines);
    expect(view).toMatchObject({
      action: "test",
      actionLabel: "Test image",
      enabled: true,
      engineId: "comfyui",
    });
  });

  it("says ComfyUI does not list an installed model yet, and offers no test", () => {
    const view = modelRowView(row({ state: "installed", seenByEngine: false }), null, []);
    expect(view).toMatchObject({ action: "none", enabled: false });
    expect(view.detail).toMatch(/does not list it yet/);
  });

  it("shows progress for the model that is downloading, and holds back the others", () => {
    const active = { id: "sd15", done: GIB, total: 4265146304 };
    expect(modelRowView(row(), active, [])).toMatchObject({
      action: "stop",
      enabled: true,
      progress: 25,
    });
    const other = modelRowView(row({ id: "sdxl-turbo", label: "SDXL-Turbo" }), active, []);
    expect(other).toMatchObject({ action: "install", enabled: false });
    expect(other.reason).toMatch(/sd15 is downloading/);
  });

  it("offers no action for a name clash, and shows the reason", () => {
    const reason =
      "A different file named v1-5-pruned-emaonly.safetensors is already in the folder.";
    const view = modelRowView(row({ state: "conflict", canInstall: false, reason }), null, []);
    expect(view).toMatchObject({ action: "none", enabled: false });
    expect(view.detail).toBe(reason);
  });

  it("explains the folder and the engines in one line each", () => {
    expect(folderText(null)).toMatch(/No models folder set/);
    expect(folderText("D:\\ComfyUI\\models\\checkpoints")).toContain("D:\\ComfyUI");
    expect(engineStatusText([])).toMatch(/No local image engine answers/);
    expect(
      engineStatusText([
        { id: "comfyui", health: "healthy", models: ["a.safetensors", "b.safetensors"] },
      ]),
    ).toBe("comfyui: healthy · 2 checkpoints visible");
  });

  it("writes sizes to two decimals in GB, and a download as a whole percent", () => {
    expect(gigabytesText(4265146304)).toBe("3.97 GB");
    expect(downloadPercent({ done: GIB, total: 4 * GIB })).toBe(25);
    expect(downloadPercent(null)).toBe(0);
  });
});

describe("model default steps and CFG (#39)", () => {
  it("shows the default steps and CFG the host will use, and nothing when unknown", async () => {
    const { modelRowView } = await import("../www/images-models-model.js");
    const base = { id: "m", label: "M", state: "installed", fileName: "m.safetensors" };
    expect(modelRowView({ ...base, preset: { steps: 20, cfg: 1 } }, null, []).presetText).toBe(
      "Default: 20 steps · CFG 1",
    );
    expect(modelRowView({ ...base, preset: { steps: 4, cfg: 1.5 } }, null, []).presetText).toBe(
      "Default: 4 steps · CFG 1.5",
    );
    expect(modelRowView(base, null, []).presetText).toBe("");
  });
});
