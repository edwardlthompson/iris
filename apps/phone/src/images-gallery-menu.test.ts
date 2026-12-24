import { describe, expect, it } from "vitest";
import {
  GALLERY_MENU_ACTIONS,
  base64FromDataUrl,
  galleryFileName,
  galleryMenuHtml,
  referenceFromReceipt,
  upscaleRequest,
  varyRequest,
} from "../www/images-gallery-menu.js";
import { saveGalleryImage } from "../www/images-save.js";

const esc = (s: string) => s;

describe("gallery menu", () => {
  it("offers Save, Edit prompt, Retry, Vary, Use as reference, Upscale ×2 and ×4, and Delete", () => {
    expect(GALLERY_MENU_ACTIONS.map((a) => a.id)).toEqual([
      "save",
      "fav",
      "prompt",
      "copySettings",
      "retry",
      "vary",
      "compare",
      "reference",
      "upscale",
      "upscale4",
      "removeBg",
      "exportSvg",
      "metadata",
      "delete",
    ]);
  });

  it("makes a gallery image the reference by its stored id, with its prompt as the name", () => {
    expect(referenceFromReceipt({ id: "img-9", prompt: "a red fox" })).toEqual({
      id: "img-9",
      name: "a red fox",
    });
    expect(referenceFromReceipt({ id: "img-9", prompt: "" })).toEqual({
      id: "img-9",
      name: "img-9",
    });
    expect(referenceFromReceipt({ prompt: "no id" })).toBeNull();
    expect(referenceFromReceipt(null)).toBeNull();
    const long = referenceFromReceipt({ id: "img-1", prompt: "x".repeat(300) });
    expect(long?.name.length).toBe(120);
  });

  it("upscales at 2 or 4 and doubles or quadruples the size, capped at 8192", () => {
    const r = { id: "img-1", prompt: "fox", width: 1024, height: 768 };
    expect(upscaleRequest(r, 2)).toEqual({
      prompt: "fox",
      engine: "auto",
      op: "upscale",
      inputImageId: "img-1",
      scale: 2,
      width: 2048,
      height: 1536,
    });
    const big = upscaleRequest({ id: "b", prompt: "", width: 4096, height: 2048 }, 4);
    expect(big.scale).toBe(4);
    expect(big.width).toBe(8192);
    expect(big.height).toBe(8192);
    expect(big.prompt).toBe("upscale");
  });

  it("varies with the same prompt, engine and seed, and says nothing it does not know", () => {
    const r = {
      id: "img-2",
      prompt: "fox",
      engineId: "comfyui",
      model: "sdxl",
      steps: 20,
      width: 512,
      height: 512,
      seed: 42,
    };
    expect(varyRequest(r)).toEqual({
      prompt: "fox",
      engine: "comfyui",
      width: 512,
      height: 512,
      steps: 20,
      model: "sdxl",
      seed: 42,
    });
    const bare = varyRequest({ id: "x", prompt: "cat", width: 256, height: 256 });
    expect(bare).toEqual({ prompt: "cat", engine: "auto", width: 256, height: 256 });
    expect("seed" in bare).toBe(false);
  });

  it("builds a safe PNG file name from the prompt and id", () => {
    expect(galleryFileName({ id: "img-abc", prompt: "A Red Fox!!" })).toBe("a-red-fox-img-abc.png");
  });

  it("renders action buttons and the full prompt in the sheet", () => {
    const longPrompt = "A".repeat(150);
    const html = galleryMenuHtml({ id: "x", prompt: longPrompt }, esc);
    expect(html).toContain('data-gallery-action="save"');
    expect(html).toContain('data-gallery-action="prompt"');
    expect(html).toContain('data-gallery-action="upscale"');
    expect(html).toContain('data-gallery-action="upscale4"');
    expect(html).toContain('data-gallery-action="vary"');
    expect(html).toContain('data-gallery-action="reference"');
    expect(html).toContain(longPrompt);
  });

  it("pulls base64 from a data URL", () => {
    expect(base64FromDataUrl("data:image/png;base64,QUJD")).toBe("QUJD");
    expect(base64FromDataUrl(null)).toBeNull();
  });
});

describe("saveGalleryImage", () => {
  const DOC = { filename: "fox.png", base64: "QUJD" };

  it("uses IrisLink.saveImage on Android", async () => {
    const win = {
      Capacitor: { Plugins: { IrisLink: { saveImage: async () => ({ saved: true }) } } },
      atob: (s: string) => s,
    };
    expect(await saveGalleryImage(DOC, win)).toBe("saved");
  });

  it("uses onHostSave on Tauri Desktop before falling back to <a download>", async () => {
    const hostSaves: unknown[] = [];
    const win = {
      __TAURI_INTERNALS__: {},
      atob: () => "ABC",
      URL: { createObjectURL: () => "blob:1", revokeObjectURL: () => {} },
      document: {
        createElement: () => ({ click: () => {}, remove: () => {} }),
        body: { appendChild: () => {} },
      },
    };
    expect(
      await saveGalleryImage(DOC, win, { onHostSave: (doc: unknown) => hostSaves.push(doc) }),
    ).toBe("saved");
    expect(hostSaves).toEqual([
      {
        filename: expect.stringMatching(/^fox-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.png$/),
        mime: "image/png",
        base64: "QUJD",
      },
    ]);
  });

  it("uses showSaveFilePicker on Desktop when available", async () => {
    const writes: unknown[] = [];
    const win = {
      atob: () => "ABC",
      Blob: class {
        constructor(public parts: unknown[]) {}
      },
      showSaveFilePicker: async () => ({
        createWritable: async () => ({
          write: async (b: unknown) => writes.push(b),
          close: async () => {},
        }),
      }),
    };
    expect(await saveGalleryImage(DOC, win)).toBe("saved");
    expect(writes).toHaveLength(1);
  });

  it("falls back to an <a download> when no picker exists", async () => {
    const clicks: string[] = [];
    const win = {
      atob: () => "ABC",
      Blob: class {
        constructor() {}
      },
      URL: { createObjectURL: () => "blob:1", revokeObjectURL: () => {} },
      document: {
        createElement: () => {
          const el: { href?: string; download?: string; click: () => void; remove: () => void } = {
            click: () => clicks.push(el.download || ""),
            remove: () => {},
          };
          return el;
        },
        body: { appendChild: () => {} },
      },
    };
    expect(await saveGalleryImage(DOC, win)).toBe("downloaded");
    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toMatch(/^fox-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.png$/);
  });
});

describe("gallery search and bulk download (#47)", () => {
  const rows = [
    { id: "a1", prompt: "A red fox in snow", contentMode: "standard" },
    { id: "b2", prompt: "Blue harbour at dusk", contentMode: "standard" },
    { id: "c3", prompt: "Fox mask, studio", contentMode: "unrestricted" },
  ];

  it("filterReceipts matches the prompt without case, and an empty query keeps every row", async () => {
    const { filterReceipts } = await import("../www/images-gallery-menu.js");
    expect(filterReceipts(rows, "  FOX ").map((r: { id: string }) => r.id)).toEqual(["a1", "c3"]);
    expect(filterReceipts(rows, "")).toHaveLength(3);
    expect(filterReceipts(rows, "zzz")).toEqual([]);
    expect(filterReceipts(undefined as never, "x")).toEqual([]);
  });

  it("bulkSavable saves every selected image, Unrestricted ones included: Iris does not hold back the user's own pictures", async () => {
    const { bulkSavable } = await import("../www/images-gallery-menu.js");
    const out = bulkSavable(rows, new Set(["a1", "c3", "missing"]));
    expect(out.savable.map((r: { id: string }) => r.id)).toEqual(["a1", "c3"]);
    expect(bulkSavable(rows, new Set()).savable).toEqual([]);
  });
});
