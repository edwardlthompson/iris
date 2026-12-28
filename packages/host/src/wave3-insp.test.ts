import { z } from "zod";
import { describe, expect, it } from "vitest";
import { registerDefaultEngines } from "./engine-supervisor.js";
import { parseAppleMetalInfo, parseRocmSmiJson } from "./image-hardware.js";
import { buildLlamacppArgs } from "./llamacpp-flags.js";
import { LOCAL_ENGINE_PRESETS, parseGgufHeader } from "./local-engine-presets.js";
import { fitsLocalVram } from "./local-fit.js";
import { summarizePromptCache } from "./prompt-cache-stats.js";
import {
  normalizeReasoningEffort,
  toAnthropicPayload,
  toGeminiPayload,
} from "./protocol-normalize.js";
import { buildJsonSchemaResponseFormat, parseStructuredOutput } from "./structured-output.js";
import { adjustComplexityForSession, channelWeightWithBackoff } from "./weighted-routing.js";

describe("Wave 3 INSP parity (INSP-08..15)", () => {
  it("INSP-08: summarizes prompt cache hit ratio and savings", () => {
    const res = summarizePromptCache([
      {
        ts: 1,
        kind: "chat",
        targetId: "c1",
        targetLabel: "c",
        inputTokens: 1000,
        cacheReadTokens: 9000,
      },
    ]);
    expect(res.hitRatioPct).toBe(90);
    expect(res.estimatedSavingsUsd).toBeGreaterThan(0);
  });

  it("INSP-09: normalizes reasoning effort and Anthropic/Gemini payloads", () => {
    expect(normalizeReasoningEffort("deep")).toBe("high");
    const ant = toAnthropicPayload(
      "claude",
      [
        { role: "system", content: "S" },
        { role: "user", content: "Hi" },
      ],
      { effort: "medium" },
    );
    expect(ant.system).toBe("S");
    const gem = toGeminiPayload([{ role: "user", content: "Hi" }], { effort: "low" });
    expect(gem.contents).toBeDefined();
  });

  it("INSP-10 & INSP-11: adjusts complexity, applies channel backoff, and parses structured JSON", () => {
    expect(
      adjustComplexityForSession(0.3, { turnCount: 9, recentFailures: 2, hasDiff: true }),
    ).toBe(0.65);
    expect(channelWeightWithBackoff({ baseWeight: 1, consecutiveFailures: 5 }).disabled).toBe(true);
    const parsed = parseStructuredOutput(
      '```json\n{"tier":"savings"}\n```',
      z.object({ tier: z.string() }),
    );
    expect(parsed).toEqual({ ok: true, data: { tier: "savings" } });
    expect(buildJsonSchemaResponseFormat("triage", { type: "object" }).type).toBe("json_schema");
  });

  it("INSP-12..15: supervises default engines, supports MoE offload/IQ quants, ROCm/Metal, and GGUF header", () => {
    const sup = registerDefaultEngines();
    expect(sup.statusAll().map((e) => e.id)).toEqual(
      expect.arrayContaining(["ollama", "comfyui", "audio"]),
    );
    const args = buildLlamacppArgs("m.gguf", { nCpuMoe: 12, tensorSplit: "0.6,0.4" });
    expect(args).toContain("--n-cpu-moe");
    expect(args).toContain("--tensor-split");
    expect(fitsLocalVram({ paramsB: 30, quant: "IQ2_XXS" }, 12).ok).toBe(true);
    expect(
      parseRocmSmiJson(
        '{"card0":{"Card series":"RX 7900","VRAM Total Memory (B)":"25769803776","VRAM Total Used Memory (B)":"1073741824"}}',
      )?.vendor,
    ).toBe("amd");
    expect(
      parseAppleMetalInfo('{"SPDisplaysDataType":[{"sppci_model":"Apple M4 Max"}]}', 65536)
        ?.vramTotalMb,
    ).toBe(65536);
    expect(LOCAL_ENGINE_PRESETS.map((p) => p.id)).toEqual(["vllm", "sglang", "mlx-lm"]);
    const hdr = new Uint8Array(24);
    hdr.set([0x47, 0x47, 0x55, 0x46]);
    const dv = new DataView(hdr.buffer);
    dv.setUint32(4, 3, true);
    dv.setBigUint64(8, 42n, true);
    dv.setBigUint64(16, 18n, true);
    expect(parseGgufHeader(hdr)).toEqual({ valid: true, version: 3, tensorCount: 42, kvCount: 18 });
  });
});
