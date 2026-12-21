import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_OLLAMA_WINDOW_TOKENS,
  forgetOllamaWindows,
  localContextBudget,
  ollamaWindowTokens,
} from "./pool-local-context.js";

describe("localContextBudget", () => {
  it("keeps a 32K window from filling: little history, and elision well before it is full", () => {
    const b = localContextBudget(32_768);
    expect(b.historyChars).toBeGreaterThanOrEqual(10_000);
    expect(b.historyChars).toBeLessThanOrEqual(20_000);
    expect(b.compactChars).toBeGreaterThanOrEqual(40_000);
    expect(b.compactChars).toBeLessThanOrEqual(70_000);
    expect(b.targetChars).toBeLessThan(b.compactChars);
    expect(b.keepTail).toBeLessThanOrEqual(10);
  });

  it("grows with the window", () => {
    const small = localContextBudget(32_768);
    const large = localContextBudget(131_072);
    expect(large.compactChars).toBeGreaterThan(small.compactChars * 3);
    expect(large.historyChars).toBeGreaterThan(small.historyChars);
  });

  it("never drops below a usable floor on a tiny window", () => {
    const b = localContextBudget(4_096);
    expect(b.historyChars).toBeGreaterThanOrEqual(2_000);
    expect(b.compactChars).toBeGreaterThanOrEqual(8_000);
    expect(b.targetChars).toBeLessThan(b.compactChars);
  });
});

describe("ollamaWindowTokens", () => {
  let srv: Server | undefined;
  let base = "";
  let loaded: Array<{ name: string; model: string; context_length: number }> = [];
  let asked = 0;
  const savedEnv = process.env.IRIS_OLLAMA_CTX;

  beforeEach(async () => {
    forgetOllamaWindows();
    delete process.env.IRIS_OLLAMA_CTX;
    loaded = [];
    asked = 0;
    srv = createServer((req, res) => {
      if (req.url === "/api/ps") {
        asked += 1;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ models: loaded }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => srv!.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  });

  afterEach(async () => {
    if (savedEnv === undefined) delete process.env.IRIS_OLLAMA_CTX;
    else process.env.IRIS_OLLAMA_CTX = savedEnv;
    await new Promise<void>((r) => srv!.close(() => r()));
  });

  it("reads the window Ollama loaded the model with", async () => {
    loaded = [{ name: "qwen3.5:27b", model: "qwen3.5:27b", context_length: 65_536 }];
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(65_536);
  });

  it("assumes conservative 16K default when the model is not loaded yet", async () => {
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(DEFAULT_OLLAMA_WINDOW_TOKENS);
    expect(DEFAULT_OLLAMA_WINDOW_TOKENS).toBe(16_384);
  });

  it("remembers the last window it saw after the model is unloaded", async () => {
    loaded = [{ name: "qwen3.5:27b", model: "qwen3.5:27b", context_length: 49_152 }];
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(49_152);
    loaded = [];
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(49_152);
  });

  it("lets IRIS_OLLAMA_CTX decide without asking the server", async () => {
    process.env.IRIS_OLLAMA_CTX = "16384";
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(16_384);
    expect(asked).toBe(0);
  });

  it("ignores a nonsense override", async () => {
    process.env.IRIS_OLLAMA_CTX = "12";
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(DEFAULT_OLLAMA_WINDOW_TOKENS);
  });

  it("falls back to the default when the server is not there", async () => {
    await new Promise<void>((r) => srv!.close(() => r()));
    expect(await ollamaWindowTokens(base, "qwen3.5:27b")).toBe(DEFAULT_OLLAMA_WINDOW_TOKENS);
    srv = createServer();
    await new Promise<void>((r) => srv!.listen(0, "127.0.0.1", () => r()));
  });
});
