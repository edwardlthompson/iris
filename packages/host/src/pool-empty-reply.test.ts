import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runPoolTurn } from "./pool-runtime.js";
import { postPoolStream } from "./pool-stream.js";
import { QuotaLimitError } from "./quota-failure.js";

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;
const savedKey = process.env.LITELLM_MASTER_KEY;
// A real Venice key in the environment makes runPoolTurn fetch the live balance first,
// so these tests must clear it to stay independent of the machine they run on.
const savedVeniceKey = process.env.VENICE_API_KEY;

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVeniceKey === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVeniceKey;
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const sse = (chunks: unknown[]) =>
  chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";

async function withServer<T>(
  body: string,
  run: (port: number, root: string) => Promise<T>,
): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), "iris-pool-empty-"));
  dirs.push(root);
  process.env.IRIS_HOME = root;
  delete process.env.LITELLM_MASTER_KEY;
  delete process.env.VENICE_API_KEY;
  const srv = createServer((req, res) => {
    if (req.url === "/v1/chat/completions") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(body);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  const port = (srv.address() as { port: number }).port;
  writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-testkey99\n");
  writeFileSync(
    join(root, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/test",
    }),
  );
  try {
    return await run(port, root);
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
}

const reasoningOnly = sse([
  { model: "venice/test", choices: [{ delta: { reasoning_content: "Investigating…" } }] },
]);

describe("empty pool replies", () => {
  it("parses finish_reason and reports a missing usage chunk", async () => {
    const body = sse([
      { choices: [{ delta: { content: "hi" } }] },
      { choices: [{ delta: {}, finish_reason: "length" }] },
    ]);
    await withServer(body, async (port) => {
      const res = await postPoolStream({
        base: `http://127.0.0.1:${port}`,
        key: "",
        model: "venice/test",
        messages: [],
        tools: false,
      });
      expect(res.finishReason).toBe("length");
      expect(res.usageMissing).toBe(true);
    });
  });

  it("fails a reasoning-only stream with no usage instead of returning a placeholder", async () => {
    await withServer(reasoningOnly, async () => {
      const err = await runPoolTurn("go", "pool:venice/test").catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toMatch(/no reply text/);
      expect((err as Error).message).toMatch(/no usage reported/);
      expect((err as Error).message).not.toMatch(/\(empty reply\)/);
    });
  });

  it("treats finish_reason length with no text as a token-limit failure", async () => {
    const body = sse([
      { choices: [{ delta: { reasoning_content: "thinking" } }] },
      { choices: [{ delta: {}, finish_reason: "length" }] },
      { choices: [], usage: { prompt_tokens: 5, completion_tokens: 9 } },
    ]);
    await withServer(body, async () => {
      const err = await runPoolTurn("go", "pool:venice/test").catch((e: unknown) => e);
      expect(err).toBeInstanceOf(QuotaLimitError);
      expect((err as QuotaLimitError).kind).toBe("tokens");
    });
  });
});
