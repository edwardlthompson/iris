import { MAX_IMAGE_BYTES } from "./image-store.js";

/** The largest side a reference picture may have. A larger picture is refused before it reaches an engine. */
const MAX_SIDE = 8192;

export type ReferencePicture = {
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
  width: number;
  height: number;
};

export type ReferenceCheck =
  { ok: true; reference: ReferencePicture } | { ok: false; reason: string };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Width and height from a PNG's IHDR chunk, or null when the header is short or wrong. */
function pngSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 24) return null;
  if (!PNG_SIGNATURE.every((v, i) => b[i] === v)) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Width and height from the first baseline or progressive frame (SOF) segment of a JPEG, or null. */
function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    // 0xC4 (DHT), 0xC8 and 0xCC are not frame headers even though they sit in the SOF range.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (i + 9 > b.length) return null;
      return { height: view.getUint16(i + 5), width: view.getUint16(i + 7) };
    }
    // Standalone markers carry no length; fill bytes (0xFF) pad before a marker.
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7) ||
      marker === 0xff
    ) {
      i += marker === 0xff ? 1 : 2;
      continue;
    }
    i += 2 + view.getUint16(i + 2);
  }
  return null;
}

/**
 * The reference picture the phone uploaded, checked before it is stored. It is base64 with no line breaks, at most
 * the stored-image limit once decoded, and a PNG or JPEG whose sides are both between 1 and 8192.
 */
export function referenceFromPhone(data: string): ReferenceCheck {
  if (
    typeof data !== "string" ||
    data.length === 0 ||
    data.length % 4 !== 0 ||
    !BASE64.test(data)
  ) {
    return { ok: false, reason: "The picture is not valid base64 data." };
  }
  const bytes = new Uint8Array(Buffer.from(data, "base64"));
  if (bytes.length === 0) return { ok: false, reason: "The picture is empty." };
  if (bytes.length > MAX_IMAGE_BYTES)
    return { ok: false, reason: "The picture is too large to use as a reference." };
  const png = pngSize(bytes);
  const jpeg = png ? null : jpegSize(bytes);
  const found = png ?? jpeg;
  if (!found) return { ok: false, reason: "A reference picture must be a PNG or a JPEG." };
  if (found.width < 1 || found.height < 1 || found.width > MAX_SIDE || found.height > MAX_SIDE) {
    return { ok: false, reason: "The picture's size is outside what Iris can use as a reference." };
  }
  return {
    ok: true,
    reference: {
      bytes,
      mime: png ? "image/png" : "image/jpeg",
      width: found.width,
      height: found.height,
    },
  };
}
