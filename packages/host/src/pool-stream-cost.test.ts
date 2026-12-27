import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { postPoolStream } from "./pool-stream.js";

/**
 * #161: a pool turn's cost reaches the spend guard. The proxy's own cost (usage.cost in the stream, then the response
 * header) is used first; a reply that reports no usage is priced from its characters instead of coming back as $0.
 */

const sse = (chunks: unknown[]) =>
  chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";

async function streamFrom<T>(
  headers: Record<string, string>,
  chunks: unknown[],
  run: (base: string) => Promise<T>,
): Promise<T> {
  const srv = createServer((req, res) => {
    req.resume();
    res.writeHead(200, { "content-type": "text/event-stream", ...headers });
    res.end(sse(chunks));
  });
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const port = (srv.address() as { port: number }).port;
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

const ask = (base: string) =>
  postPoolStream({ base, key: "", model: "venice/test", messages: [], tools: false });

describe("a pool stream's cost reaches the spend guard (#161)", () => {
  it("takes the proxy's cost header when the stream reports tokens but no cost", async () => {
    const res = await streamFrom(
      { "x-litellm-response-cost": "0.0042" },
      [
        { model: "venice/test", choices: [{ delta: { content: "hi" } }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
        { choices: [], usage: { prompt_tokens: 3, completion_tokens: 1 } },
      ],
      ask,
    );
    expect(res.costUsd).toBeCloseTo(0.0042, 6);
  });

  it("prices the characters when the stream reports no usage and no cost", async () => {
    const res = await streamFrom(
      {},
      [
        { model: "venice/test", choices: [{ delta: { content: "x".repeat(800) } }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
      ],
      ask,
    );
    expect(res.usageMissing).toBe(true);
    expect(res.costUsd).toBeGreaterThan(0);
  });

  it("keeps the cost the stream itself reports ahead of the header", async () => {
    const res = await streamFrom(
      { "x-litellm-response-cost": "0.02" },
      [
        { model: "venice/test", choices: [{ delta: { content: "hi" } }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
        { choices: [], usage: { prompt_tokens: 3, completion_tokens: 1, cost: 0.01 } },
      ],
      ask,
    );
    expect(res.costUsd).toBeCloseTo(0.01, 6);
  });

  it("still prices a reported usage that carries no cost", async () => {
    const res = await streamFrom(
      {},
      [
        { model: "venice/test", choices: [{ delta: { content: "hi" } }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
        { choices: [], usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } },
      ],
      ask,
    );
    expect(res.costUsd).toBeGreaterThan(0);
  });
});
