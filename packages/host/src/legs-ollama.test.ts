import { describe, expect, it } from "vitest";
import { LEG_CATALOG, probeOllamaDaemonStatus, probeOllamaModels } from "./legs.js";

describe("Ollama leg detection", () => {
  it("includes ollama in LEG_CATALOG", () => {
    const entry = LEG_CATALOG.find((l) => l.id === "ollama");
    expect(entry).toBeDefined();
    expect(entry?.label).toBe("Ollama (Local)");
  });

  it("returns installed model names when Ollama /api/tags responds ok", async () => {
    const fakeFetch = (async () => ({
      ok: true,
      json: async () => ({
        models: [{ name: "qwen2.5-coder:32b" }, { model: "deepseek-r1:14b" }],
      }),
    })) as unknown as typeof fetch;

    const models = await probeOllamaModels(fakeFetch);
    expect(models).toEqual(["qwen2.5-coder:32b", "deepseek-r1:14b"]);
  });

  it("returns an empty array when Ollama is offline or errors", async () => {
    const offlineFetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;

    const models = await probeOllamaModels(offlineFetch);
    expect(models).toEqual([]);
  });

  it("distinguishes an online daemon with 0 models from an offline daemon", async () => {
    const emptyOk = (async () => ({
      ok: true,
      json: async () => ({ models: [] }),
    })) as unknown as typeof fetch;
    expect(await probeOllamaDaemonStatus(emptyOk)).toEqual({ online: true, models: [] });

    const offline = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    expect(await probeOllamaDaemonStatus(offline)).toEqual({ online: false, models: [] });
  });
});
