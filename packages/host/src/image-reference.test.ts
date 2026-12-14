import { describe, expect, it } from "vitest";
import { referenceFromPhone } from "./image-reference.js";
import { MAX_IMAGE_BYTES } from "./image-store.js";

/** A minimal PNG header: the signature, then an IHDR chunk with the width and height. */
function pngBytes(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(b.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return b;
}

/** A minimal JPEG: SOI, then a baseline SOF0 segment with the height and width. */
function jpegBytes(width: number, height: number): Uint8Array {
  const b = new Uint8Array([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 3, 1, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0,
  ]);
  const view = new DataView(b.buffer);
  view.setUint16(7, height);
  view.setUint16(9, width);
  return b;
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

describe("referenceFromPhone", () => {
  it("accepts a PNG and reads its size", () => {
    const out = referenceFromPhone(b64(pngBytes(640, 480)));
    expect(out).toMatchObject({
      ok: true,
      reference: { mime: "image/png", width: 640, height: 480 },
    });
  });

  it("accepts a JPEG and reads its size from the SOF segment", () => {
    const out = referenceFromPhone(b64(jpegBytes(512, 256)));
    expect(out).toMatchObject({
      ok: true,
      reference: { mime: "image/jpeg", width: 512, height: 256 },
    });
  });

  it("refuses bytes that are not a PNG or JPEG", () => {
    const out = referenceFromPhone(b64(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])));
    expect(out).toMatchObject({ ok: false });
  });

  it("refuses WebP, which the phone file picker does not offer", () => {
    const webp = new Uint8Array(30);
    webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0);
    expect(referenceFromPhone(b64(webp))).toMatchObject({ ok: false });
  });

  it("refuses data that is not base64", () => {
    expect(referenceFromPhone("not base64 !!")).toMatchObject({ ok: false });
    expect(referenceFromPhone("")).toMatchObject({ ok: false });
    expect(referenceFromPhone(42 as unknown as string)).toMatchObject({ ok: false });
  });

  it("refuses a picture over the stored-image limit", () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(pngBytes(8, 8), 0);
    expect(referenceFromPhone(b64(big))).toMatchObject({ ok: false });
  });

  it("refuses a picture with a zero side", () => {
    expect(referenceFromPhone(b64(pngBytes(0, 480)))).toMatchObject({ ok: false });
  });
});
