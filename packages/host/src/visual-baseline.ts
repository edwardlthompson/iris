import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function baselineDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "visual-baselines");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function safeName(key: string): string {
  return (
    key
      .replace(/[^a-z0-9_-]+/gi, "-")
      .toLowerCase()
      .slice(0, 64) || "default"
  );
}

function sha256File(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

/** Save a screenshot as the named visual-regression baseline (A-062). */
export function saveVisualBaseline(
  key: string,
  imagePath: string,
): { ok: boolean; path?: string; sha256?: string; error?: string } {
  const src = resolve(imagePath);
  if (!existsSync(src)) return { ok: false, error: `Source image not found: ${src}` };
  const dest = join(baselineDir(), `${safeName(key)}.png`);
  copyFileSync(src, dest);
  return { ok: true, path: dest, sha256: sha256File(dest) };
}

/** Compare a current screenshot against its saved baseline (byte hash + size delta, A-062). */
export function compareVisualBaseline(
  key: string,
  currentImagePath: string,
): { ok: boolean; matched?: boolean; baselinePath?: string; byteDelta?: number; error?: string } {
  const base = join(baselineDir(), `${safeName(key)}.png`);
  if (!existsSync(base)) return { ok: false, error: `No baseline saved for "${key}".` };
  const cur = resolve(currentImagePath);
  if (!existsSync(cur)) return { ok: false, error: `Current image not found: ${cur}` };
  const baseBuf = readFileSync(base);
  const curBuf = readFileSync(cur);
  const matched =
    createHash("sha256").update(baseBuf).digest("hex") ===
    createHash("sha256").update(curBuf).digest("hex");
  return {
    ok: true,
    matched,
    baselinePath: base,
    byteDelta: curBuf.length - baseBuf.length,
  };
}
