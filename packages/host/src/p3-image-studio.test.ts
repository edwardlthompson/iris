import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildStudioPromptAndSize,
  exportSvgVector,
  readPngMetadata,
  validateComfyWorkflowJson,
} from "./image-studio.js";

describe("P3 Image Studio & Workflow helpers", () => {
  it("builds studio conditioning, reads PNG tEXt metadata, validates Comfy JSON, and exports SVG", () => {
    const built = buildStudioPromptAndSize("cyberpunk cat", {
      aspectRatio: "16:9",
      brandPalette: ["#0ea5e9", "#111827"],
      seamlessTile: true,
      loras: [{ name: "neon", weight: 0.8 }],
      seed: 42,
    });
    expect(built.width).toBe(1344);
    expect(built.height).toBe(768);
    expect(built.seed).toBe(42);
    expect(built.prompt).toContain("<lora:neon:0.8>");
    expect(built.prompt).toContain("seamless tileable texture");

    // Minimal PNG header + tEXt chunk ("parameters\0steps: 20") + IEND
    const keyVal = Buffer.from("parameters\0steps: 20", "utf8");
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(keyVal.length, 0);
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      lenBuf,
      Buffer.from("tEXt", "ascii"),
      keyVal,
      Buffer.alloc(4),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from("IEND", "ascii"),
      Buffer.alloc(4),
    ]);
    expect(readPngMetadata(png).parameters).toBe("steps: 20");

    expect(validateComfyWorkflowJson('{"3":{"class_type":"KSampler"}}')).toEqual({
      ok: true,
      nodeCount: 1,
    });
    expect(validateComfyWorkflowJson("[]").ok).toBe(false);

    const dir = mkdtempSync(join(tmpdir(), "iris-svg-"));
    try {
      const p = join(dir, "in.png");
      const s = join(dir, "out.svg");
      writeFileSync(p, png);
      expect(exportSvgVector(p, s, 512, 512)).toBe(true);
      expect(readFileSync(s, "utf8")).toContain('viewBox="0 0 512 512"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
