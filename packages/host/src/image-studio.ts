import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ImageStudioParams {
  negativePrompt?: string;
  seed?: number;
  denoisingStrength?: number;
  aspectRatio?: "1:1" | "16:9" | "9:16" | "4:3" | "3:2" | "21:9";
  sampler?: string;
  cfgScale?: number;
  steps?: number;
  grid2x2?: boolean;
  maskDataUrl?: string;
  outpaint?: { top?: number; bottom?: number; left?: number; right?: number };
  removeBg?: boolean;
  srefUrl?: string;
  crefUrl?: string;
  controlNet?: "none" | "pose" | "depth" | "canny";
  loras?: Array<{ name: string; weight: number }>;
  adetailer?: boolean;
  brandPalette?: string[];
  seamlessTile?: boolean;
}

const ASPECT_MAP: Record<string, [number, number]> = {
  "1:1": [1024, 1024],
  "16:9": [1344, 768],
  "9:16": [768, 1344],
  "4:3": [1152, 896],
  "3:2": [1248, 832],
  "21:9": [1536, 640],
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

/** Parse PNG `tEXt` metadata chunks (`parameters`, `prompt`, `workflow`) without external deps. */
export function readPngMetadata(pngBuf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  if (pngBuf.length < 8 || pngBuf.readUInt32BE(0) !== 0x89504e47) return out;
  let off = 8;
  while (off + 12 <= pngBuf.length) {
    const len = pngBuf.readUInt32BE(off);
    const type = pngBuf.subarray(off + 4, off + 8).toString("ascii");
    if (off + 12 + len > pngBuf.length) break;
    if (type === "tEXt") {
      const data = pngBuf.subarray(off + 8, off + 8 + len);
      const nul = data.indexOf(0);
      if (nul > 0) {
        out[data.subarray(0, nul).toString("latin1")] = data.subarray(nul + 1).toString("utf8");
      }
    }
    if (type === "IEND") break;
    off += 12 + len;
  }
  return out;
}

/** Remove image background via local Python `rembg` when available. */
export async function removeBackgroundLocal(
  inPath: string,
  outPath: string,
): Promise<{ ok: boolean; message: string }> {
  if (!existsSync(inPath)) return { ok: false, message: "Input image not found." };
  const py =
    "import sys; from rembg import remove; open(sys.argv[2],'wb').write(remove(open(sys.argv[1],'rb').read()))";
  try {
    await execFileAsync("python", ["-c", py, inPath, outPath], {
      windowsHide: true,
      timeout: 30_000,
    });
    return { ok: true, message: `Background removed -> ${outPath}` };
  } catch (err) {
    return {
      ok: false,
      message: `rembg unavailable: ${err instanceof Error ? err.message : String(err)}`.slice(
        0,
        200,
      ),
    };
  }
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

/** Export a raster image into a scalable SVG wrapper/vector file. */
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
