import { describe, expect, it } from "vitest";
import {
  renderedSizeNote,
  requestedSize,
  sizeChoiceFor,
  snapSide,
  SIZE_MAX,
  SIZE_MIN,
} from "../www/images-tab-model.js";

describe("snapSide", () => {
  it("rounds to the nearest 64 and keeps the side between 256 and 2048", () => {
    expect(snapSide("1000")).toBe(1024);
    expect(snapSide(700)).toBe(704);
    expect(snapSide("100")).toBe(SIZE_MIN);
    expect(snapSide("9000")).toBe(SIZE_MAX);
  });

  it("returns null for blank or non-numeric input", () => {
    expect(snapSide("")).toBeNull();
    expect(snapSide(undefined)).toBeNull();
    expect(snapSide("wide")).toBeNull();
  });
});

describe("requestedSize", () => {
  it("uses a preset as chosen when there is no aspect", () => {
    expect(requestedSize({ size: "1536x1024", aspect: "" })).toEqual({ width: 1536, height: 1024 });
  });

  it("uses the typed width and height for a custom size", () => {
    expect(
      requestedSize({ size: "custom", customWidth: "768", customHeight: "1280", aspect: "" }),
    ).toEqual({
      width: 768,
      height: 1280,
    });
  });

  it("falls back to a square side for a blank custom field", () => {
    expect(
      requestedSize({ size: "custom", customWidth: "", customHeight: "512", aspect: "" }),
    ).toEqual({
      width: 1024,
      height: 512,
    });
  });

  it("an aspect overrides the size: it keeps the longer side and sets the other from the ratio", () => {
    // Tall preset 1024x1536 with 3:2 → long side 1536 becomes the width, height follows the ratio.
    expect(requestedSize({ size: "1024x1536", aspect: "3:2" })).toEqual({
      width: 1536,
      height: 1024,
    });
    // Square with 16:9 → width 1024, height 576.
    expect(requestedSize({ size: "1024x1024", aspect: "16:9" })).toEqual({
      width: 1024,
      height: 576,
    });
    // Portrait ratio 9:16 → height is the long side.
    expect(
      requestedSize({ size: "custom", customWidth: "512", customHeight: "1024", aspect: "9:16" }),
    ).toEqual({
      width: 576,
      height: 1024,
    });
  });

  it("snaps every side it returns to 64", () => {
    const out = requestedSize({ size: "1024x1024", aspect: "4:3" });
    expect(out.width % 64).toBe(0);
    expect(out.height % 64).toBe(0);
  });
});

describe("sizeChoiceFor", () => {
  it("maps a preset size back to its select value", () => {
    expect(sizeChoiceFor(1024, 1536)).toEqual({ size: "1024x1536" });
  });

  it("maps any other size to custom with its sides filled in", () => {
    expect(sizeChoiceFor(768, 512)).toEqual({
      size: "custom",
      customWidth: 768,
      customHeight: 512,
    });
  });
});

describe("renderedSizeNote", () => {
  it("says nothing when the host rendered the size asked for", () => {
    expect(renderedSizeNote({ width: 1024, height: 1024 }, { width: 1024, height: 1024 })).toBe("");
  });

  it("says the real size and the one asked for when the host changed it", () => {
    expect(renderedSizeNote({ width: 1536, height: 1536 }, { width: 1024, height: 1024 })).toBe(
      "Rendered at 1024×1024; you asked for 1536×1536.",
    );
  });

  it("says nothing when the receipt has no size", () => {
    expect(renderedSizeNote({ width: 1024, height: 1024 }, {})).toBe("");
  });
});
