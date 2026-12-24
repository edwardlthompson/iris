import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  WHY_FEATURED_HINTS,
  buildLiteLlmVeniceConfig,
  buildOpenCodeLiteLlmConfig,
  dropRetiredVeniceModels,
  persistedRetiredVeniceIds,
  recordedRetiredNotLive,
  validateVeniceApiKey,
} from "./venice-featured.js";

describe("retired Venice models", () => {
  it("drops MiniMax M2.5 from a saved list and keeps the rest in order", () => {
    expect(dropRetiredVeniceModels(["minimax-m2-5", "minimax-m4", "qwen-3-8-max"])).toEqual([
      "minimax-m4",
      "qwen-3-8-max",
    ]);
  });

  it("leaves a list with no retired model unchanged", () => {
    const ids = ["minimax-m4", "claude-opus-5-5"];
    expect(dropRetiredVeniceModels(ids)).toEqual(ids);
  });

  it("drops z-ai-glm-5-turbo, which Venice retired", () => {
    expect(dropRetiredVeniceModels(["z-ai-glm-5-turbo", "z-ai-glm-5-3"])).toEqual(["z-ai-glm-5-3"]);
  });

  it("also drops the ids the daily Venice check recorded as retired", () => {
    expect(dropRetiredVeniceModels(["qwen-x", "minimax-m4"], ["qwen-x"])).toEqual(["minimax-m4"]);
  });

  it("reads the ids the daily check recorded, and none when there is no record", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-retired-"));
    const file = join(dir, "venice-models.json");
    writeFileSync(
      file,
      JSON.stringify({
        models: ["minimax-m4"],
        retiredModels: [{ id: "qwen-x", retiredOn: "2026-12-23" }],
      }),
      "utf8",
    );
    expect(persistedRetiredVeniceIds(file)).toEqual(["qwen-x"]);
    expect(persistedRetiredVeniceIds(join(dir, "missing.json"))).toEqual([]);
  });

  it("a recorded retirement that Venice lists again today is not dropped", () => {
    expect(recordedRetiredNotLive(["qwen-x", "old-y"], ["qwen-x", "qwen-z"])).toEqual(["old-y"]);
  });

  it("with no live list, every recorded retirement still applies", () => {
    expect(recordedRetiredNotLive(["qwen-x"], [])).toEqual(["qwen-x"]);
  });
});

describe("venice-featured", () => {
  it("validates a Venice API key against /api/v1/models and returns model ids", async () => {
    const mockFetch = async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)?.Authorization).toBe("Bearer vn_test_key");
      return new Response(
        JSON.stringify({ data: [{ id: "claude-opus-4-5" }, { id: "deepseek-v4" }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    const res = await validateVeniceApiKey("vn_test_key", mockFetch as unknown as typeof fetch);
    expect(res).toEqual({
      ok: true,
      modelCount: 2,
      models: ["claude-opus-4-5", "deepseek-v4"],
    });
  });

  it("rejects empty or unauthorized Venice keys", async () => {
    const empty = await validateVeniceApiKey("   ");
    expect(empty.ok).toBe(false);

    const mock401 = async () => new Response("Unauthorized", { status: 401 });
    const bad = await validateVeniceApiKey("bad", mock401 as unknown as typeof fetch);
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("401");
  });

  it("generates LiteLLM config.yaml referencing env vars without embedding secrets", () => {
    const yaml = buildLiteLlmVeniceConfig();
    expect(yaml).toContain("api_base: https://api.venice.ai/api/v1");
    expect(yaml).toContain("api_key: os.environ/VENICE_API_KEY");
    expect(yaml).toContain("master_key: os.environ/LITELLM_MASTER_KEY");
  });

  it("generates opencode.json pointing at local LiteLLM", () => {
    const raw = buildOpenCodeLiteLlmConfig({ defaultModel: "litellm/venice/deepseek-v4" });
    const parsed = JSON.parse(raw);
    expect(parsed.provider.litellm.options.baseURL).toBe("http://localhost:4000/v1");
    expect(parsed.model).toBe("litellm/venice/deepseek-v4");
    expect(WHY_FEATURED_HINTS.length).toBeGreaterThanOrEqual(5);
  });
});
