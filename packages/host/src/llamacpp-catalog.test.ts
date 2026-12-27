import { describe, expect, it } from "vitest";
import {
  LLAMACPP_CATALOG,
  MUSE_GLIMMER_1_5_30B,
  findLlamacppCatalogEntry,
  pinnedGgufUrl,
  validateLlamacppEntry,
} from "./llamacpp-catalog.js";

describe("llamacpp catalog (S92-05 / brief S91-05)", () => {
  it("pins Muse Glimmer 1.5 30B Q4_K_M with Apache 2.0, sha256, fallback, and 20 GB VRAM floor", () => {
    expect(LLAMACPP_CATALOG).toHaveLength(1);
    const entry = findLlamacppCatalogEntry("muse-glimmer-1.5-30b");
    expect(entry).toEqual(MUSE_GLIMMER_1_5_30B);
    expect(entry?.licence).toBe("Apache 2.0");
    expect(entry?.quant).toBe("Q4_K_M");
    expect(entry?.minFreeVramGb).toBe(20);
    expect(entry?.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(entry?.fallback?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pinnedGgufUrl(MUSE_GLIMMER_1_5_30B.source)).toBe(
      "https://huggingface.co/bartowski/Muse-Glimmer-1.5-30B-GGUF/resolve/3c3ccdaf7ac7a143554f67852ad2979e7ceb3733/Muse-Glimmer-1.5-30B-Q4_K_M.gguf",
    );
  });

  it("refuses any entry missing a valid 64-hex sha256 checksum", () => {
    const broken = {
      ...MUSE_GLIMMER_1_5_30B,
      source: { ...MUSE_GLIMMER_1_5_30B.source, sha256: "" },
    };
    expect(() => validateLlamacppEntry(broken)).toThrow(/sha256/i);
  });
});
