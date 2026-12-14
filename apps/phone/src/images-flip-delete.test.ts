import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bulkDeleteHtml, neighbourWithPicture, swipeStep } from "../www/images-gallery-menu.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

describe("flipping between generated images", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  const has = (r: { id: string }) => r.id !== "b";

  it("steps to the next and previous image that has its picture loaded", () => {
    expect(neighbourWithPicture(list, 0, 1, has)).toBe(2);
    expect(neighbourWithPicture(list, 2, -1, has)).toBe(0);
  });

  it("returns -1 at either end of the gallery, for a bad step, or for an unknown position", () => {
    expect(neighbourWithPicture(list, 3, 1, has)).toBe(-1);
    expect(neighbourWithPicture(list, 0, -1, has)).toBe(-1);
    expect(neighbourWithPicture(list, 2, 0, has)).toBe(-1);
    expect(neighbourWithPicture(list, -1, 1, has)).toBe(-1);
    expect(neighbourWithPicture(null as unknown as never[], 0, 1, has)).toBe(-1);
  });

  it("turns a swipe into a step: left is next, right is previous, a short drag is nothing", () => {
    expect(swipeStep(-80)).toBe(1);
    expect(swipeStep(80)).toBe(-1);
    expect(swipeStep(20)).toBe(0);
    expect(swipeStep(Number.NaN)).toBe(0);
  });
});

describe("bulk delete asks before it removes anything", () => {
  it("names the count in the sheet, with the Delete button and the cancel button", () => {
    const one = bulkDeleteHtml(1, esc, "<CLOSE>");
    expect(one).toContain("Delete 1 image?");
    expect(one).toContain("data-bulk-delete");
    expect(one).toContain("<CLOSE>");
    expect(bulkDeleteHtml(3, esc)).toContain("Delete 3 images?");
  });

  it("escapes the text it puts in the sheet", () => {
    expect(bulkDeleteHtml(2, (s: string) => `[${s}]`)).toContain("[2 images]");
  });
});

describe("the preview and the gallery are wired to the helpers", () => {
  it("the preview steps with arrows and swipes, and only closes when the step opened another picture", () => {
    const preview = readFileSync(join(www, "image-preview.js"), "utf8");
    expect(preview).toContain("onStep = null");
    expect(preview).toMatch(/ev\.key === "ArrowLeft" && onStep/);
    expect(preview).toMatch(/if \(onStep\?\.\(dir\)\) close\(\);/);
    expect(preview).toMatch(/swipeStep\(/);
    expect(preview).toMatch(/data-pv="next"/);
  });

  it("the gallery has Delete selected and Delete all shown, and both ask first", () => {
    const tab = readFileSync(join(www, "images-tab.js"), "utf8");
    expect(tab).toContain('id="imgGalleryDelete"');
    expect(tab).toContain('id="imgGalleryDeleteAll"');
    expect(tab).toMatch(/confirmBulkDelete\(\[\.\.\.selected\]\)/);
    expect(tab).toMatch(/function confirmBulkDelete\(ids\)/);
    expect(tab).toMatch(/openReceiptPreview\(r\);/);
    expect(tab).toContain('id="imgGalleryAll"');
  });
});
