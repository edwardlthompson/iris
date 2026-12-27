import { describe, expect, it } from "vitest";
import {
  baseKey,
  buildGroups,
  fitsMachine,
  is4Bit,
  isDraftFile,
  paramsFromSafetensors,
  localBuildVerdict,
  pickBuild,
  plausibleBuild,
  quantOf,
  smallest4Bit,
} from "../www/local-builds-model.js";

describe("quantOf reads the quantization from a GGUF file name", () => {
  it.each([
    ["Qwen3.5-27B-IQ4_NL.gguf", "IQ4_NL"],
    ["Qwen3.5-27B-Q4_K_M.gguf", "Q4_K_M"],
    ["Model-UD-Q4_K_XL.gguf", "UD-Q4_K_XL"],
    ["BF16/Qwen3.5-27B-BF16-00001-of-00002.gguf", "BF16"],
    ["Q8_0/model-Q8_0-00002-of-00003.gguf", "Q8_0"],
  ])("%s is %s", (file, quant) => {
    expect(quantOf(file)).toBe(quant);
  });

  it("returns null for a file with no quantization tag", () => {
    expect(quantOf("README.md")).toBeNull();
  });
});

describe("is4Bit accepts the 4-bit families only", () => {
  it("accepts IQ4, Q4 and Unsloth's dynamic UD-Q4 builds", () => {
    for (const q of ["IQ4_XS", "IQ4_NL", "Q4_K_M", "Q4_0", "UD-Q4_K_XL"])
      expect(is4Bit(q)).toBe(true);
  });

  it("rejects 1-, 2-, 3-, 5-, 6-, 8-bit and full-precision builds", () => {
    for (const q of ["IQ2_XXS", "Q3_K_M", "IQ3_M", "Q5_K_S", "Q6_K", "Q8_0", "BF16"])
      expect(is4Bit(q)).toBe(false);
  });
});

describe("buildGroups adds each quantization's parts and skips projector and non-GGUF files", () => {
  it("sums multi-part files and ignores mmproj and non-GGUF files", () => {
    const files = [
      { path: "BF16/x-BF16-00001-of-00002.gguf", size: 40 },
      { path: "BF16/x-BF16-00002-of-00002.gguf", size: 10 },
      { path: "x-Q4_K_M.gguf", size: 15 },
      { path: "mmproj-x-f16.gguf", size: 2 },
      { path: "README.md", size: 1 },
    ];
    expect(buildGroups(files)).toEqual([
      { quant: "BF16", bytes: 50 },
      { quant: "Q4_K_M", bytes: 15 },
    ]);
  });

  it("drops a quantization whose file size is unknown, rather than under-counting it", () => {
    const files = [
      { path: "x-Q4_K_M-00001-of-00002.gguf", size: 8 },
      { path: "x-Q4_K_M-00002-of-00002.gguf", size: null },
      { path: "x-Q8_0.gguf", size: 30 },
    ];
    expect(buildGroups(files)).toEqual([{ quant: "Q8_0", bytes: 30 }]);
  });
});

describe("smallest4Bit picks the smallest 4-bit build", () => {
  it("ignores larger and non-4-bit builds", () => {
    const groups = [
      { quant: "Q8_0", bytes: 30 },
      { quant: "Q4_K_M", bytes: 17 },
      { quant: "IQ4_XS", bytes: 15 },
      { quant: "Q3_K_M", bytes: 13 },
    ];
    expect(smallest4Bit(groups)).toEqual({ quant: "IQ4_XS", bytes: 15 });
  });

  it("returns null when no build is 4-bit", () => {
    expect(smallest4Bit([{ quant: "Q8_0", bytes: 30 }])).toBeNull();
  });
});

describe("baseKey compares repositories by model name, ignoring the owner and the GGUF suffix", () => {
  it("matches a GGUF repository to its model, and rejects variants", () => {
    expect(baseKey("zai-org/GLM-5.4")).toBe("glm54");
    expect(baseKey("Xylolabs/GLM-5.4-GGUF")).toBe("glm54");
    expect(baseKey("unsloth/Qwen3.5-27B-GGUF")).toBe("qwen3527b");
    expect(baseKey("AtomicChat/GLM-5.4-Uncensored-GSQ-RCO-GGUF")).not.toBe("glm54");
    expect(baseKey("DevQuasar/zai-org.GLM-5.4-BF16-GGUF")).not.toBe("glm54");
  });
});

describe("pickBuild takes the GGUF repository for the same model", () => {
  const candidates = [
    { id: "Xylolabs/GLM-5.4-GGUF", downloads: 21452 },
    { id: "AtomicChat/GLM-5.4-Uncensored-GSQ-RCO-GGUF", downloads: 17020 },
    { id: "unsloth/GLM-5.4-GGUF", downloads: 9000 },
    { id: "zai-org/GLM-5.4-GGUF", downloads: 50 },
  ];

  it("prefers the model's own org, then a trusted quantizer, then the most downloaded", () => {
    expect(pickBuild("zai-org/GLM-5.4", candidates)?.id).toBe("zai-org/GLM-5.4-GGUF");
    expect(pickBuild("zai-org/GLM-5.4", candidates.slice(0, 3))?.id).toBe("unsloth/GLM-5.4-GGUF");
    expect(pickBuild("zai-org/GLM-5.4", candidates.slice(0, 1))?.id).toBe("Xylolabs/GLM-5.4-GGUF");
  });

  it("returns null when no candidate is the same model", () => {
    expect(pickBuild("zai-org/GLM-5.4", [candidates[1]])).toBeNull();
    expect(pickBuild("zai-org/GLM-5.4", [])).toBeNull();
  });
});

describe("fitsMachine: a build fits when its size plus the context cache is within 512 GB", () => {
  it("accepts exactly 512 GB and rejects anything larger", () => {
    expect(fitsMachine(510e9)).toBe(true);
    expect(fitsMachine(510.1e9)).toBe(false);
  });
});

describe("localBuildVerdict: a local model counts only with a 4-bit build that fits", () => {
  it("rejects a model with no build, rejects a build too big, and accepts one that fits", () => {
    expect(localBuildVerdict(null)).toEqual({
      ok: false,
      reason: "no 4-bit GGUF build on Hugging Face",
    });
    expect(localBuildVerdict({ repo: "x/y-GGUF", quant: "Q4_K_M", bytes: 600e9 })).toEqual({
      ok: false,
      reason: "4-bit build too big for a 512 GB machine",
    });
    expect(localBuildVerdict({ repo: "x/y-GGUF", quant: "Q4_K_M", bytes: 400e9 })).toEqual({
      ok: true,
    });
  });
});

describe("plausibleBuild: a 4-bit build's size must match the model's parameter count", () => {
  it("accepts a 4-bit size of about half a byte to a byte per parameter", () => {
    expect(plausibleBuild(14.98e9, 27.78)).toBe(true);
    expect(plausibleBuild(1.67e9, 2.6)).toBe(true);
  });

  it("rejects a file far too small for the model, or one at full precision", () => {
    expect(plausibleBuild(0.2e9, 35)).toBe(false);
    expect(plausibleBuild(1.3e9, 300)).toBe(false);
    expect(plausibleBuild(3.0e9, 1.5)).toBe(false);
  });

  it("with no parameter count, accepts any build of at least 2 GB and rejects a fragment", () => {
    expect(plausibleBuild(5e9, null)).toBe(true);
    expect(plausibleBuild(0.7e9, null)).toBe(false);
  });
});

describe("draft files are not the model: MTP and dflash helpers in a repository never count as a build", () => {
  it("flags a speculative-decoding helper in an MTP or dflash folder or file name", () => {
    expect(isDraftFile("MTP/mtp-Qwen4-35B-A3B-Q4_K.gguf")).toBe(true);
    expect(isDraftFile("MTP/dflash-Qwen4-35B-A3B-Q4_K_M.gguf")).toBe(true);
    expect(isDraftFile("UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf")).toBe(false);
  });

  it("leaves a draft helper out of the groups, so it can never be the smallest 4-bit build", () => {
    const groups = buildGroups([
      { path: "MTP/mtp-Qwen4-35B-A3B-Q4_K.gguf", size: 1.58e9 },
      { path: "UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf", size: 20.52e9 },
      { path: "UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf", size: 11.52e9 },
    ]);
    expect(groups.map((g) => g.quant)).toEqual(["UD-IQ4_XS"]);
    expect(smallest4Bit(groups)).toEqual({ quant: "UD-IQ4_XS", bytes: 32.04e9 });
  });
});

describe("paramsFromSafetensors: the parameter count when the export has none", () => {
  it("reads the billions of parameters from a Hugging Face model record", () => {
    expect(paramsFromSafetensors({ safetensors: { total: 56823261843 } })).toBeCloseTo(56.82, 2);
  });

  it("returns null for a record with no safetensors total", () => {
    expect(paramsFromSafetensors({})).toBeNull();
    expect(paramsFromSafetensors({ safetensors: { total: 0 } })).toBeNull();
    expect(paramsFromSafetensors(null)).toBeNull();
  });
});
