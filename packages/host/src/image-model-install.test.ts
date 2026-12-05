import { describe, expect, it } from "vitest";
import type { ImageModelFile, InstallPlan } from "./image-install.js";
import { createModelInstaller, type InstallEvent } from "./image-model-install.js";

const model: ImageModelFile = {
  id: "tiny",
  label: "Tiny test model",
  fileName: "tiny.safetensors",
  url: "https://example.invalid/tiny.safetensors",
  bytes: 10,
  sha256: "0".repeat(64),
  license: "test licence",
};

/** The plan for a folder with room and nothing downloaded yet. */
const readyPlan = (m: ImageModelFile, folder: string): InstallPlan => ({
  id: m.id,
  label: m.label,
  destination: `${folder}/${m.fileName}`,
  bytes: m.bytes,
  license: m.license,
  state: "missing",
  haveBytes: 0,
  needBytes: m.bytes,
  freeBytes: 100,
  canInstall: true,
  reason: null,
});

/** Lets the background download and its events finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("model installer", () => {
  it("lists each catalogue model with its plan, and never the full file path", async () => {
    const installer = createModelInstaller({
      catalogue: [model],
      plan: async (m, folder) => readyPlan(m, folder),
    });
    const rows = await installer.states("D:/ComfyUI/models/checkpoints");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "tiny", state: "missing", canInstall: true });
    expect(rows[0]).not.toHaveProperty("destination");
  });

  it("explains that no folder is set yet, without reading the disk", async () => {
    const installer = createModelInstaller({
      catalogue: [model],
      plan: async () => {
        throw new Error("the disk must not be read without a folder");
      },
    });
    const rows = await installer.states(null);
    expect(rows[0]).toMatchObject({ state: "missing", canInstall: false });
    expect(rows[0]?.reason).toMatch(/Set the ComfyUI models folder first/);
  });

  it("downloads with progress, then reports done", async () => {
    const events: InstallEvent[] = [];
    const installer = createModelInstaller({
      catalogue: [model],
      plan: async (m, folder) => readyPlan(m, folder),
      install: async (m, folder, opts) => {
        opts.onProgress?.({ done: 4, total: m.bytes });
        opts.onProgress?.({ done: 10, total: m.bytes });
        return { status: "installed" as const, path: `${folder}/${m.fileName}`, bytes: m.bytes };
      },
      progressEveryMs: 0,
    });
    expect(await installer.start("tiny", "D:/models", (e) => events.push(e))).toEqual({ ok: true });
    await settle();
    expect(events.map((e) => e.type)).toEqual([
      "image_install_progress",
      "image_install_progress",
      "image_install_done",
    ]);
    expect(events[2]).toMatchObject({
      type: "image_install_done",
      id: "tiny",
      status: "installed",
    });
    expect(installer.active()).toBeNull();
  });

  it("refuses an unknown model, and a model it cannot install here, and says why", async () => {
    const installer = createModelInstaller({
      catalogue: [model],
      plan: async (m, folder) => ({
        ...readyPlan(m, folder),
        canInstall: false,
        reason: "Not enough free space: tiny.safetensors needs 0.00 GB plus 1 GB spare.",
      }),
      install: async () => {
        throw new Error("nothing must download here");
      },
    });
    expect(await installer.start("nope", "D:/models", () => undefined)).toEqual({
      ok: false,
      reason: expect.stringMatching(/not in the catalogue/),
    });
    expect(await installer.start("tiny", "D:/models", () => undefined)).toEqual({
      ok: false,
      reason: expect.stringMatching(/Not enough free space/),
    });
  });

  it("refuses a second download while one is running", async () => {
    let release: () => void = () => undefined;
    const installer = createModelInstaller({
      catalogue: [model, { ...model, id: "other", fileName: "other.safetensors" }],
      plan: async (m, folder) => readyPlan(m, folder),
      install: (m, folder) =>
        new Promise((resolve) => {
          release = () =>
            resolve({ status: "installed", path: `${folder}/${m.fileName}`, bytes: m.bytes });
        }),
    });
    await installer.start("tiny", "D:/models", () => undefined);
    expect(await installer.start("other", "D:/models", () => undefined)).toEqual({
      ok: false,
      reason: expect.stringMatching(/already downloading/),
    });
    release();
  });

  it("reports the reason when a download fails, and clears the active download", async () => {
    const events: InstallEvent[] = [];
    const installer = createModelInstaller({
      catalogue: [model],
      plan: async (m, folder) => readyPlan(m, folder),
      install: async () => {
        throw new Error("Checksum mismatch for tiny.safetensors: the download was corrupt.");
      },
    });
    await installer.start("tiny", "D:/models", (e) => events.push(e));
    await settle();
    expect(events).toEqual([
      {
        type: "image_install_error",
        id: "tiny",
        reason: expect.stringMatching(/Checksum mismatch/),
      },
    ]);
    expect(installer.active()).toBeNull();
  });

  it("stops a running download, and says it can be started again to resume", async () => {
    const events: InstallEvent[] = [];
    const installer = createModelInstaller({
      catalogue: [model],
      plan: async (m, folder) => readyPlan(m, folder),
      install: (_m, _folder, opts) =>
        new Promise((_resolve, reject) => {
          opts.signal?.addEventListener("abort", () =>
            reject(new Error("This operation was aborted")),
          );
        }),
    });
    await installer.start("tiny", "D:/models", (e) => events.push(e));
    expect(installer.stop()).toBe(true);
    await settle();
    expect(events).toEqual([
      {
        type: "image_install_error",
        id: "tiny",
        reason: expect.stringMatching(/Download stopped\. Start it again to resume/),
      },
    ]);
    expect(installer.stop()).toBe(false);
  });
});
