/**
 * Shrinks a picture before it is sent. The chat and the bot composer both use it, so a picture is the same
 * size wherever it is sent from: the longer side comes down to MAX_SIDE, and a smaller picture is not scaled up.
 */

/** The longest side, in pixels, that a sent picture keeps. */
export const MAX_SIDE = 1280;

/** The factor that brings the longer side down to maxSide, and never above 1. */
export function shrinkScale(width, height, maxSide = MAX_SIDE) {
  return Math.min(1, maxSide / Math.max(width, height));
}

/** Draws the picture at its shrunk size and encodes it as JPEG. */
export function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = shrinkScale(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("encode"))),
        "image/jpeg",
        0.82,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("read"));
    };
    img.src = url;
  });
}

/**
 * Reads a picture file for a send: the shrunk JPEG as a data URL (for the strip), and its base64 bytes and
 * name (for the host).
 */
export async function readPhoto(file) {
  const blob = await shrinkImage(file);
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(blob);
  });
  return {
    url,
    data: url.slice(url.indexOf(",") + 1),
    name: file.name || "photo.jpg",
    type: "image/jpeg",
  };
}
