/** Smallest and largest side a phone may ask for. The engine's own cap (clampJobSize) applies after this. */
const MIN_SIDE = 64;
const MAX_SIDE = 4096;

/**
 * The size the phone asked for, checked before it reaches the engine. Both sides are needed; a side that
 * is not a finite number is dropped (the whole size is then undefined and the engine uses its default).
 * Each side is kept between 64 and 4096 and rounded to a multiple of 8.
 */
export function sizeFromPhone(
  width: number | undefined,
  height: number | undefined,
): { width: number; height: number } | undefined {
  if (!width || !height) return undefined;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return undefined;
  if (width <= 0 || height <= 0) return undefined;
  const side = (n: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(n / 8) * 8));
  return { width: side(width), height: side(height) };
}
