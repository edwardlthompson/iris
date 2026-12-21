import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { inflateSync } from "node:zlib";
import { pythonCandidates } from "./platform-compat.js";

const execFileAsync = promisify(execFile);

export interface ImageStudioParams {
  negativePrompt?: string;
  seed?: number;
  denoisingStrength?: number;
  aspectRatio?: "1:1" | "16:9" | "9:16" | "4:3" | "3:2" | "21:9" | "5:2";
  sampler?: string;
  scheduler?: string;
  cfgScale?: number;
  steps?: number;
  grid2x2?: boolean;
  maskDataUrl?: string;
  outpaint?: { top?: number; bottom?: number; left?: number; right?: number };
  removeBg?: boolean;
  srefUrl?: string;
  crefUrl?: string;
  controlNet?: "none" | "pose" | "depth" | "canny" | "scribble" | "lineart" | "tile";
  loras?: Array<{ name: string; weight: number }>;
  adetailer?: boolean;
  brandPalette?: string[];
  seamlessTile?: boolean;
  transparentBg?: boolean;
}

const ASPECT_MAP: Record<string, [number, number]> = {
  "1:1": [1024, 1024],
  "16:9": [1344, 768],
  "9:16": [768, 1344],
  "4:3": [1152, 896],
  "3:2": [1248, 832],
  "21:9": [1536, 640],
  "5:2": [1600, 640],
};

/** Resolve pixel dimensions and prompt conditioning suffixes from `ImageStudioParams`. */
export function buildStudioPromptAndSize(
  prompt: string,
  params: ImageStudioParams = {},
): { prompt: string; negativePrompt: string; width: number; height: number; seed: number } {
  const [width, height] = ASPECT_MAP[params.aspectRatio || "1:1"] || [1024, 1024];
  const extras: string[] = [];
  if (params.brandPalette?.length) extras.push(`color palette: ${params.brandPalette.join(", ")}`);
  if (params.seamlessTile) extras.push("seamless tileable texture");
  if (params.transparentBg) extras.push("isolated on transparent background");
  if (params.loras?.length) {
    extras.push(params.loras.map((l) => `<lora:${l.name}:${l.weight}>`).join(" "));
  }
  const fullPrompt = extras.length ? `${prompt.trim()}, ${extras.join(", ")}` : prompt.trim();
  const seed =
    params.seed != null && params.seed >= 0
      ? Math.floor(params.seed)
      : Math.floor(Math.random() * 2_147_483_647);
  return {
    prompt: fullPrompt,
    negativePrompt: String(params.negativePrompt || "").trim(),
    width,
    height,
    seed,
  };
}

/** Parse PNG `tEXt`, `iTXt`, and compressed `zTXt` metadata chunks without external deps (E-041). */
export function readPngMetadata(pngBuf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  if (pngBuf.length < 8 || pngBuf.readUInt32BE(0) !== 0x89504e47) return out;
  let off = 8;
  while (off + 12 <= pngBuf.length) {
    const len = pngBuf.readUInt32BE(off);
    const type = pngBuf.subarray(off + 4, off + 8).toString("ascii");
    if (off + 12 + len > pngBuf.length) break;
    const data = pngBuf.subarray(off + 8, off + 8 + len);
    if (type === "tEXt") {
      const nul = data.indexOf(0);
      if (nul > 0) {
        out[data.subarray(0, nul).toString("latin1")] = data.subarray(nul + 1).toString("utf8");
      }
    } else if (type === "zTXt") {
      const nul = data.indexOf(0);
      if (nul > 0 && nul + 2 <= data.length && data[nul + 1] === 0) {
        try {
          out[data.subarray(0, nul).toString("latin1")] = inflateSync(
            data.subarray(nul + 2),
          ).toString("utf8");
        } catch {
          /* ignore corrupt zTXt */
        }
      }
    } else if (type === "iTXt") {
      const nul1 = data.indexOf(0);
      if (nul1 > 0 && nul1 + 3 <= data.length) {
        const key = data.subarray(0, nul1).toString("latin1");
        const compFlag = data[nul1 + 1];
        const nul2 = data.indexOf(0, nul1 + 3);
        const nul3 = nul2 >= 0 ? data.indexOf(0, nul2 + 1) : -1;
        if (nul3 >= 0) {
          const textBytes = data.subarray(nul3 + 1);
          try {
            out[key] =
              compFlag === 1 ? inflateSync(textBytes).toString("utf8") : textBytes.toString("utf8");
          } catch {
            /* ignore corrupt iTXt */
          }
        }
      }
    }
    if (type === "IEND") break;
    off += 12 + len;
  }
  return out;
}

/** Remove image background via local Python `rembg` across Windows/macOS/Linux (E-018). */
export async function removeBackgroundLocal(
  inPath: string,
  outPath: string,
): Promise<{ ok: boolean; message: string }> {
  if (!existsSync(inPath)) return { ok: false, message: "Input image not found." };
  const pyCode =
    "import sys; from rembg import remove; open(sys.argv[2],'wb').write(remove(open(sys.argv[1],'rb').read()))";
  let lastErr = "";
  for (const bin of pythonCandidates()) {
    try {
      await execFileAsync(bin, ["-c", pyCode, inPath, outPath], {
        windowsHide: true,
        timeout: 30_000,
      });
      return { ok: true, message: `Background removed -> ${outPath}` };
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, message: `rembg unavailable: ${lastErr}`.slice(0, 200) };
}

/** Validate an imported ComfyUI API workflow JSON object. */
export function validateComfyWorkflowJson(raw: string): {
  ok: boolean;
  nodeCount: number;
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, { class_type?: string }>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, nodeCount: 0, error: "Workflow must be a JSON object keyed by node ID." };
    }
    const keys = Object.keys(parsed);
    const valid = keys.filter((k) => typeof parsed[k]?.class_type === "string");
    if (!valid.length)
      return { ok: false, nodeCount: 0, error: "No ComfyUI class_type nodes found." };
    return { ok: true, nodeCount: valid.length };
  } catch (err) {
    return { ok: false, nodeCount: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Trace a simple RGBA pixel grid into run-length encoded true SVG `<path>` elements (E-031). */
export function traceBitmapRunsToSvg(
  width: number,
  height: number,
  rgba: Uint8Array,
  alphaThreshold = 32,
): string {
  const buckets = new Map<string, string[]>();
  for (let y = 0; y < height; y += 1) {
    let x = 0;
    while (x < width) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3] ?? 0;
      if (a < alphaThreshold) {
        x += 1;
        continue;
      }
      // Quantize RGB to 4-bit per channel so similar runs merge cleanly into compact vector paths.
      const r = (rgba[i]! >> 4) * 17;
      const g = (rgba[i + 1]! >> 4) * 17;
      const b = (rgba[i + 2]! >> 4) * 17;
      const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
      let endX = x + 1;
      while (endX < width) {
        const j = (y * width + endX) * 4;
        if (
          (rgba[j + 3] ?? 0) < alphaThreshold ||
          (rgba[j]! >> 4) * 17 !== r ||
          (rgba[j + 1]! >> 4) * 17 !== g ||
          (rgba[j + 2]! >> 4) * 17 !== b
        ) {
          break;
        }
        endX += 1;
      }
      const list = buckets.get(hex) ?? [];
      list.push(`M${x} ${y}h${endX - x}v1h-${endX - x}z`);
      buckets.set(hex, list);
      x = endX;
    }
  }
  const paths = [...buckets.entries()]
    .map(([fill, cmds]) => `<path fill="${fill}" d="${cmds.join("")}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${paths}</svg>\n`;
}

/** Export a raster image into real SVG paths via `vtracer`/`potrace` when available, or metadata SVG wrapper (E-031). */
export async function exportSvgVectorAsync(
  pngPath: string,
  svgOutPath: string,
  width = 1024,
  height = 1024,
): Promise<{ ok: boolean; mode: "vtracer" | "potrace" | "embedded"; error?: string }> {
  if (!existsSync(pngPath)) return { ok: false, mode: "embedded", error: "Input PNG not found." };
  for (const [bin, args] of [
    ["vtracer", ["--input", pngPath, "--output", svgOutPath]],
    ["potrace", [pngPath, "-s", "-o", svgOutPath]],
  ] as const) {
    try {
      await execFileAsync(bin, [...args], { windowsHide: true, timeout: 30_000 });
      if (existsSync(svgOutPath)) return { ok: true, mode: bin };
    } catch {
      /* try next vector tracer */
    }
  }
  const b64 = readFileSync(pngPath).toString("base64");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><image href="data:image/png;base64,${b64}" width="${width}" height="${height}"/></svg>\n`;
  writeFileSync(svgOutPath, svg, "utf8");
  return { ok: true, mode: "embedded" };
}

/** Synchronous compatibility wrapper for existing callers. */
export function exportSvgVector(
  pngPath: string,
  svgOutPath: string,
  width = 1024,
  height = 1024,
): boolean {
  if (!existsSync(pngPath)) return false;
  const b64 = readFileSync(pngPath).toString("base64");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><image href="data:image/png;base64,${b64}" width="${width}" height="${height}"/></svg>\n`;
  writeFileSync(svgOutPath, svg, "utf8");
  return true;
}
