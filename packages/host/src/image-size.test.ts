import { describe, expect, it } from "vitest";
import { sizeFromPhone } from "./image-size.js";

describe("sizeFromPhone", () => {
  it("passes a sensible width and height through", () => {
    expect(sizeFromPhone(768, 1280)).toEqual({ width: 768, height: 1280 });
  });

  it("returns undefined unless both sides are given", () => {
    expect(sizeFromPhone(1024, undefined)).toBeUndefined();
    expect(sizeFromPhone(undefined, 1024)).toBeUndefined();
    expect(sizeFromPhone(0, 1024)).toBeUndefined();
  });

  it("drops NaN, infinite and negative sides instead of sending them on", () => {
    expect(sizeFromPhone(Number.NaN, 1024)).toBeUndefined();
    expect(sizeFromPhone(Number.POSITIVE_INFINITY, 1024)).toBeUndefined();
    expect(sizeFromPhone(-512, 512)).toBeUndefined();
  });

  it("keeps a side between 64 and 4096 and rounds it to a multiple of 8", () => {
    expect(sizeFromPhone(10, 99999)).toEqual({ width: 64, height: 4096 });
    expect(sizeFromPhone(1021, 1023)).toEqual({ width: 1024, height: 1024 });
  });
});
