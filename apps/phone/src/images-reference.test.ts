import { describe, expect, it } from "vitest";
import {
  clampStrength,
  isReferenceFile,
  REFERENCE_MAX_BYTES,
  referenceRequest,
  styleAvailable,
  usesStrength,
} from "../www/images-tab-model.js";

describe("clampStrength", () => {
  it("keeps the strength between 0.05 and 1 and defaults to 0.6", () => {
    expect(clampStrength(0.3)).toBe(0.3);
    expect(clampStrength(0)).toBe(0.05);
    expect(clampStrength(4)).toBe(1);
    expect(clampStrength(Number.NaN)).toBe(0.6);
    expect(clampStrength("")).toBe(0.6);
  });
});

describe("referenceRequest", () => {
  it("adds nothing when no reference is set", () => {
    expect(referenceRequest(null, 0.5)).toEqual({});
  });

  it("asks for img2img from the stored reference at the chosen strength", () => {
    expect(referenceRequest({ id: "img-1", name: "fox.png" }, 0.45)).toEqual({
      op: "img2img",
      inputImageId: "img-1",
      strength: 0.45,
    });
  });
});

describe("isReferenceFile", () => {
  it("accepts a PNG or JPEG under the size limit", () => {
    expect(isReferenceFile({ type: "image/png", size: 1000 })).toBe(true);
    expect(isReferenceFile({ type: "image/jpeg", size: REFERENCE_MAX_BYTES })).toBe(true);
  });

  it("refuses other types, empty files and files over the limit", () => {
    expect(isReferenceFile({ type: "image/webp", size: 1000 })).toBe(false);
    expect(isReferenceFile({ type: "image/png", size: 0 })).toBe(false);
    expect(isReferenceFile({ type: "image/png", size: REFERENCE_MAX_BYTES + 1 })).toBe(false);
  });
});

describe("referenceRequest style", () => {
  it("asks for a style pass from the stored reference, with no strength", () => {
    expect(referenceRequest({ id: "img-1", name: "fox.png" }, 0.45, "style")).toEqual({
      op: "style",
      inputImageId: "img-1",
    });
  });

  it("keeps img2img when the mode is img2img", () => {
    expect(referenceRequest({ id: "img-1" }, 0.45, "img2img")).toEqual({
      op: "img2img",
      inputImageId: "img-1",
      strength: 0.45,
    });
  });

  it("adds nothing for style when no reference is set", () => {
    expect(referenceRequest(null, 0.5, "style")).toEqual({});
  });
});

describe("usesStrength", () => {
  it("is true for img2img and false for style, which has no strength", () => {
    expect(usesStrength("img2img")).toBe(true);
    expect(usesStrength("style")).toBe(false);
  });
});

describe("styleAvailable", () => {
  const healthy = { id: "comfy", health: "healthy", ops: ["generate", "img2img", "style"] };

  it("is true when a healthy engine declares the style op", () => {
    expect(styleAvailable({ engines: [healthy] })).toBe(true);
  });

  it("is false when the engine that declares style is down, when none does, or with no state", () => {
    expect(styleAvailable({ engines: [{ ...healthy, health: "down" }] })).toBe(false);
    expect(
      styleAvailable({
        engines: [{ id: "a1111", health: "healthy", ops: ["generate", "img2img"] }],
      }),
    ).toBe(false);
    expect(styleAvailable(null)).toBe(false);
  });
});
