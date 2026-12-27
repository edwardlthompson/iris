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
  const port = await listenOnReachablePort(srv);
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

/** Ports that fetch refuses outright ("bad port"), per the Fetch standard's blocked list. */
const FETCH_BAD_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465,
  512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993,
  995, 1719, 1720, 1723, 2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6697, 10080,
]);

/** Listens on an OS-picked port that fetch will reach, so a test server never lands on a refused one. */
async function listenOnReachablePort(srv: import("node:http").Server): Promise<number> {
  for (let tries = 0; tries < 50; tries++) {
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const port = (srv.address() as { port: number }).port;
    if (!FETCH_BAD_PORTS.has(port)) return port;
    await new Promise<void>((r) => srv.close(() => r()));
  }
  throw new Error("no reachable port for the test server");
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
  }, 60_000); // About 4 s alone on this machine, so it gets the longer budget that the other slow tests have.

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
  }, 60_000); // About 4 s alone on this machine, so it gets the longer budget that the other slow tests have.

  it("never hands the reasoning over as the answer when a pool reply stays empty", async () => {
    // The reasoning reads like a finished answer, but it is internal notes. A pool reply with no visible text is a
    // failed turn, so the caller can fail over; the reasoning must not reach the chat as the reply.
    const body = sse([
      {
        model: "venice/deepseek-v3.2",
        choices: [{ delta: { reasoning_content: "**Answer.** The cache holds three entries." } }],
      },
      { choices: [{ delta: {}, finish_reason: "stop" }] },
      { choices: [], usage: { prompt_tokens: 10, completion_tokens: 20 } },
    ]);
    await withServer(body, async () => {
      const err = await runPoolTurn("go", "pool:venice/test").catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toMatch(/no reply text/);
      expect((err as Error).message).not.toMatch(/cache holds/);
    });
  }, 60_000); // About 4 s alone on this machine, so it gets the longer budget that the other slow tests have.
});
