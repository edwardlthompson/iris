import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { postPoolStream } from "./pool-stream.js";

const sse = (chunks: unknown[]) =>
  chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";

const ANSWER = sse([
  { model: "venice/test", choices: [{ delta: { content: "hi" } }] },
  { choices: [{ delta: {}, finish_reason: "stop" }] },
  { choices: [], usage: { prompt_tokens: 3, completion_tokens: 1 } },
]);

/**
 * A LiteLLM stand-in. Request n gets statuses[n], and the last status repeats after that.
 * `hits()` returns how many requests it has received.
 */
async function withProxy<T>(
  statuses: number[],
  run: (base: string, hits: () => number) => Promise<T>,
): Promise<T> {
  let hits = 0;
  const srv = createServer((req, res) => {
    req.resume();
    if (req.url !== "/v1/chat/completions") {
      res.writeHead(404);
      res.end();
      return;
    }
    const status = statuses[Math.min(hits, statuses.length - 1)]!;
    hits += 1;
    if (status === 200) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(ANSWER);
      return;
    }
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "upstream failed" } }));
  });
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const port = (srv.address() as { port: number }).port;
  try {
    return await run(`http://127.0.0.1:${port}`, () => hits);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

const ask = (base: string) =>
  postPoolStream({ base, key: "", model: "venice/test", messages: [], tools: false });

// The LiteLLM log shows Venice answering 500 to one request and 200 to the next, so a short retry can get the answer.
// The retries wait 1.5 s and then 4 s, which is why these two tests take a few seconds.
describe("a pool call retries an upstream 500", () => {
  it("returns the answer when a retry succeeds", async () => {
    await withProxy([500, 200], async (base, hits) => {
      const res = await ask(base);
      expect(res.ok).toBe(true);
      expect(res.content).toBe("hi");
      expect(hits()).toBe(2);
    });
  }, 20_000);

  it("gives up after two retries and reports the 500", async () => {
    await withProxy([500], async (base, hits) => {
      const res = await ask(base);
      expect(res.ok).toBe(false);
      expect(res.status).toBe(500);
      expect(hits()).toBe(3);
    });
  }, 20_000);

  it("does not back off and retry a 400, because the request itself is the problem", async () => {
    // One compatibility retry drops the cache hints a provider may reject. A 400 that persists is returned.
    await withProxy([400], async (base, hits) => {
      const res = await ask(base);
      expect(res.status).toBe(400);
      expect(hits()).toBe(2);
    });
  });
});
