import { describe, expect, it } from "vitest";
import {
  buildLlamacppArgs,
  clampLlamacppContext,
  llamacppHealthUrl,
  normalizeLlamacppPort,
} from "./llamacpp-flags.js";

describe("llamacpp launch flags (S92-03 / brief S91-03)", () => {
  it("emits the canonical argv in stable order without --n-cpu-moe", () => {
    const argv = buildLlamacppArgs("C:/models/Muse-Glimmer-1.5-30B-Q4_K_M.gguf");
    expect(argv).toEqual([
      "-m",
      "C:/models/Muse-Glimmer-1.5-30B-Q4_K_M.gguf",
      "-c",
      "32768",
      "-fa",
      "on",
      "--jinja",
      "-ngl",
      "99",
      "--cache-type-k",
      "q8_0",
      "--cache-type-v",
      "q8_0",
      "--parallel",
      "1",
      "--host",
      "127.0.0.1",
      "--port",
      "8080",
    ]);
    expect(argv).not.toContain("--n-cpu-moe");
  });

  it("clamps out-of-range context lengths into [8192, 65536]", () => {
    expect(clampLlamacppContext(undefined)).toBe(32768);
    expect(clampLlamacppContext(1024)).toBe(8192);
    expect(clampLlamacppContext(131072)).toBe(65536);
    expect(clampLlamacppContext(16384)).toBe(16384);
  });

  it("updates the health URL when port changes and validates port range", () => {
    expect(normalizeLlamacppPort(8091)).toBe(8091);
    expect(normalizeLlamacppPort(80)).toBe(8080);
    expect(llamacppHealthUrl(8091)).toBe("http://127.0.0.1:8091/health");
    expect(buildLlamacppArgs("m.gguf", { port: 8091, context: 16384 }).slice(-4)).toEqual([
      "--host",
      "127.0.0.1",
      "--port",
      "8091",
    ]);
  });
});
