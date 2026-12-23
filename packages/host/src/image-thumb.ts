import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { pythonCandidates } from "./platform-compat.js";

const execFileAsync = promisify(execFile);

const THUMB_PY = [
  "import sys, io",
  "from PIL import Image",
  "max_px = int(sys.argv[1])",
  "data = sys.stdin.buffer.read()",
  "im = Image.open(io.BytesIO(data)).convert('RGB')",
  "im.thumbnail((max_px, max_px))",
  "out = io.BytesIO()",
  "im.save(out, format='WEBP', quality=78)",
  "sys.stdout.buffer.write(out.getvalue())",
].join("; ");

export function thumbDir(baseDir?: string): string {
  const dir =
    baseDir ?? join(process.env.IRIS_HOME || join(homedir(), ".iris"), "images", "thumbs");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Generates and caches a downscaled WEBP gallery thumbnail using Pillow (E-042, #127).
 * Falls back cleanly to original bytes when Python/Pillow is unavailable.
 */
export async function createGalleryThumbnail(
  bytes: Uint8Array,
  opts: {
    id?: string;
    maxPx?: number;
    cacheDir?: string;
    writeFileFn?: (p: string, b: Buffer) => void;
  } = {},
): Promise<{ bytes: Buffer; mime: "image/webp" | "image/png"; cached: boolean }> {
  const maxPx = Math.max(64, Math.min(1024, opts.maxPx ?? 320));
  const safeId = opts.id ? opts.id.replace(/[^A-Za-z0-9_-]/g, "_") : "";
  const cachePath = safeId ? join(thumbDir(opts.cacheDir), `${safeId}_${maxPx}.webp`) : "";
  if (cachePath && existsSync(cachePath)) {
    return { bytes: readFileSync(cachePath), mime: "image/webp", cached: true };
  }
  for (const py of pythonCandidates()) {
    try {
      const child = execFileAsync(py, ["-c", THUMB_PY, String(maxPx)], {
        encoding: "buffer",
        maxBuffer: 8 * 1024 * 1024,
        timeout: 15_000,
        windowsHide: true,
      });
      child.child.stdin?.end(Buffer.from(bytes));
      const { stdout } = await child;
      const out = Buffer.from(stdout);
      if (out.length > 16) {
        if (cachePath) {
          const { writeFileSync } = await import("node:fs");
          (opts.writeFileFn ?? writeFileSync)(cachePath, out);
        }
        return { bytes: out, mime: "image/webp", cached: false };
      }
    } catch {
      /* try next python candidate */
    }
  }
  return { bytes: Buffer.from(bytes), mime: "image/png", cached: false };
}
