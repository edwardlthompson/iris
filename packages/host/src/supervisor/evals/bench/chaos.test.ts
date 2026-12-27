import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { estimateTurnCostUsd } from "../../../cost-estimate.js";
import { postPoolStream } from "../../../pool-stream.js";
import { repairToolCallArguments } from "../../../pool-tool-repair.js";

describe("Phase 2 chaos, retry, cancellation, and cost telemetry drills", () => {
  it("estimates non-zero cloud costs when proxy headers omit cost, and keeps local models at $0", () => {
    expect(
      estimateTurnCostUsd({ model: "ollama:qwen3.5:27b", inputTokens: 5000, outputTokens: 1000 }),
    ).toBe(0);
    const sonnetCost = estimateTurnCostUsd({
      model: "pool:venice/claude-sonnet-5-5",
      inputTokens: 10_000,
      outputTokens: 2_000,
    });
    // Claude Sonnet 5.5 lists $2/M input and $10/M output (provider-prices.ts), so 10k * $2/M + 2k * $10/M = $0.04.
    expect(sonnetCost).toBeCloseTo(0.04, 4);
    const cachedCost = estimateTurnCostUsd({
      model: "pool:venice/claude-sonnet-5-5",
      inputTokens: 10_000,
      outputTokens: 2_000,
      cacheReadTokens: 8_000,
    });
    expect(cachedCost).toBeLessThan(sonnetCost);
    expect(
      estimateTurnCostUsd({
        model: "pool:venice/qwen-3-8-27b",
        inputTokens: 4_000,
        outputTokens: 500,
      }),
    ).toBeGreaterThan(0);
  });

  it("retries transient HTTP 429/502 and recovers cleanly with fallback cost estimation", async () => {
    let calls = 0;
    const srv = createServer((_req, res) => {
      calls += 1;
      if (calls === 1) {
        res.writeHead(502, { "content-type": "text/plain" });
        res.end("upstream bad gateway");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "venice/claude-sonnet-5-5",
          choices: [{ message: { content: "RECOVERED_OK" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 2000, completion_tokens: 400 },
        }),
      );
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const port = (srv.address() as AddressInfo).port;
    try {
      const out = await postPoolStream({
        base: `http://127.0.0.1:${port}`,
        key: "sk-test",
        model: "pool:venice/claude-sonnet-5-5",
        messages: [{ role: "user", content: "hi" }],
        tools: false,
      });
      expect(calls).toBe(2);
      expect(out.ok).toBe(true);
      expect(out.content).toBe("RECOVERED_OK");
      expect(out.costUsd).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });

  it("honors AbortSignal mid-stream without hanging", async () => {
    const srv = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write('data: {"choices":[{"delta":{"content":"hel"}}]}\n\n');
      // Intentionally never ends until aborted.
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const port = (srv.address() as AddressInfo).port;
    const ac = new AbortController();
    setTimeout(() => ac.abort(new Error("user_cancelled")), 120);
    try {
      await expect(
        postPoolStream({
          base: `http://127.0.0.1:${port}`,
          key: "sk-test",
          model: "pool:venice/claude-sonnet-5-5",
          messages: [{ role: "user", content: "hi" }],
          tools: false,
          abortSignal: ac.signal,
        }),
      ).rejects.toThrow();
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });

  it("repairs malformed/fenced/trailing-comma tool-call JSON payloads deterministically", () => {
    expect(repairToolCallArguments('```json\n{"path":"a.ts","start":1,}\n```')).toEqual({
      path: "a.ts",
      start: 1,
    });
    expect(repairToolCallArguments("{path: 'b.ts', content: 'hi'}")).toEqual({
      path: "b.ts",
      content: "hi",
    });
  });
});
