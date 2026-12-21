import { execFileSync } from "node:child_process";
import { inflateSync } from "node:zlib";

export interface PngInfo {
  width: number;
  height: number;
  textChunks: Record<string, string>;
}

/** Pure Node PNG header + tEXt/iTXt/zTXt metadata parser for round-trip verification. */
export function parsePngInfo(buf: Buffer): PngInfo | null {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const textChunks: Record<string, string> = {};
  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString("ascii");
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === "tEXt") {
      const nul = data.indexOf(0);
      if (nul > 0)
        textChunks[data.subarray(0, nul).toString("latin1")] = data
          .subarray(nul + 1)
          .toString("utf8");
    } else if (type === "zTXt") {
      const nul = data.indexOf(0);
      if (nul > 0 && data[nul + 1] === 0) {
        try {
          textChunks[data.subarray(0, nul).toString("latin1")] = inflateSync(
            data.subarray(nul + 2),
          ).toString("utf8");
        } catch {
          /* ignore malformed compressed chunk */
        }
      }
    } else if (type === "iTXt") {
      const nul = data.indexOf(0);
      if (nul > 0) {
        const rest = data.subarray(nul + 3);
        const lEnd = rest.indexOf(0);
        const tEnd = lEnd >= 0 ? rest.indexOf(0, lEnd + 1) : -1;
        if (tEnd >= 0) {
          textChunks[data.subarray(0, nul).toString("latin1")] = rest
            .subarray(tEnd + 1)
            .toString("utf8");
        }
      }
    } else if (type === "IEND") {
      break;
    }
  }
  return { width, height, textChunks };
}

export interface PixelHealth {
  ok: boolean;
  width: number;
  height: number;
  meanLuma: number;
  stdDev: number;
  error?: string;
}

/** Uses Python/Pillow (or fallback byte entropy) to detect blank, black, white, or corrupt images. */
export function measureImageHealth(pngPath: string): PixelHealth {
  const py = [
    "import sys, json",
    "from PIL import Image, ImageStat",
    "im = Image.open(sys.argv[1]).convert('L')",
    "st = ImageStat.Stat(im)",
    "print(json.dumps({'w':im.width,'h':im.height,'mean':round(st.mean[0],2),'std':round(st.stddev[0],2)}))",
  ].join("\n");
  try {
    const out = execFileSync("python", ["-c", py, pngPath], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 8_000,
    }).trim();
    const d = JSON.parse(out) as { w: number; h: number; mean: number; std: number };
    const ok = d.w >= 64 && d.h >= 64 && d.std > 8 && d.mean > 3 && d.mean < 252;
    return { ok, width: d.w, height: d.h, meanLuma: d.mean, stdDev: d.std };
  } catch (e) {
    return {
      ok: false,
      width: 0,
      height: 0,
      meanLuma: 0,
      stdDev: 0,
      error: e instanceof Error ? e.message.slice(0, 120) : String(e),
    };
  }
}

/** Mean absolute pixel difference (0..255) between two PNGs for seed reproducibility testing. */
export function compareImagesMae(pathA: string, pathB: string): number | null {
  const py = [
    "import sys",
    "from PIL import Image, ImageChops, ImageStat",
    "a = Image.open(sys.argv[1]).convert('RGB')",
    "b = Image.open(sys.argv[2]).convert('RGB')",
    "if a.size != b.size: print(-1)",
    "else: print(round(sum(ImageStat.Stat(ImageChops.difference(a, b)).mean)/3, 3))",
  ].join("\n");
  try {
    const out = execFileSync("python", ["-c", py, pathA, pathB], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 8_000,
    }).trim();
    const v = Number(out);
    return Number.isFinite(v) && v >= 0 ? v : null;
  } catch {
    return null;
  }
}
