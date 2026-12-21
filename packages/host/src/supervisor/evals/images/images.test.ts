import { describe, expect, it } from "vitest";
import { FREE_IMAGE_MODELS } from "../../../image-models.js";
import { auditAllImageGraphs } from "./graph-audit.js";
import { parsePngInfo } from "./pixel-metrics.js";

describe("ComfyUI image QA helpers", () => {
  it("labels censorship status explicitly on every cataloged local model", () => {
    expect(FREE_IMAGE_MODELS.length).toBeGreaterThanOrEqual(10);
    expect(FREE_IMAGE_MODELS.filter((m) => typeof m.censored !== "boolean")).toEqual([]);
  });

  it("detects structural graph bugs (like VAEEncodeForInpaint wired straight to SaveImage)", () => {
    const report = auditAllImageGraphs("CyberRealistic_Flux_V2.1_AIO.safetensors", null);
    expect(report.totalGraphs).toBeGreaterThanOrEqual(15);
    // Expected to be empty once outpaint & LTX bugs are fixed!
    expect(report.structuralErrors).toEqual([]);
  });

  it("parses PNG IHDR dimensions and tEXt metadata chunks", () => {
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdrData = Buffer.alloc(13);
    ihdrData.writeUInt32BE(512, 0);
    ihdrData.writeUInt32BE(768, 4);
    const ihdr = Buffer.concat([
      Buffer.from([0, 0, 0, 13]),
      Buffer.from("IHDR"),
      ihdrData,
      Buffer.alloc(4),
    ]);
    const textPayload = Buffer.from("prompt\0hello world", "latin1");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(textPayload.length, 0);
    const text = Buffer.concat([len, Buffer.from("tEXt"), textPayload, Buffer.alloc(4)]);
    const iend = Buffer.concat([Buffer.alloc(4), Buffer.from("IEND"), Buffer.alloc(4)]);
    const parsed = parsePngInfo(Buffer.concat([sig, ihdr, text, iend]));
    expect(parsed?.width).toBe(512);
    expect(parsed?.height).toBe(768);
    expect(parsed?.textChunks.prompt).toBe("hello world");
  });
});
