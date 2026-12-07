import { describe, expect, it } from "vitest";
import {
  GALLERY_MENU_ACTIONS,
  base64FromDataUrl,
  galleryFileName,
  galleryMenuHtml,
} from "../www/images-gallery-menu.js";
import { saveGalleryImage } from "../www/images-save.js";

const esc = (s: string) => s;

describe("gallery menu", () => {
  it("offers Save, Edit prompt, Retry, Upscale and Delete", () => {
    expect(GALLERY_MENU_ACTIONS.map((a) => a.id)).toEqual([
      "save",
      "prompt",
      "retry",
      "upscale",
      "delete",
    ]);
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
    expect(hostSaves).toEqual([{ filename: "fox.png", mime: "image/png", base64: "QUJD" }]);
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
    expect(clicks).toEqual(["fox.png"]);
  });
});
