import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { probePoolProxy, probePoolStatus } from "./pool-runtime.js";

// Rule R-16 (docs/IRIS_RULES.md): the status snapshot and the bots' status check share one answer from the proxy, so a
// status poll followed by a bot check makes one request. This was a known gap, written as an it.fails test until the
// shared answer was added (rule R-10).

const venice = vi.hoisted(() => ({ live: null as null | Record<string, unknown> }));
vi.mock("./venice-featured.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-featured.js")>()),
  fetchVeniceLiveInventory: async () => venice.live,
}));

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;
afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Runs `body` against a stub proxy. The stub counts every request it receives, whatever the path. */
async function withStubProxy(body: (requests: () => number) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "iris-shared-proxy-"));
  dirs.push(root);
  process.env.IRIS_HOME = root;
  let requests = 0;
  const server: Server = createServer((req, res) => {
    res.setHeader("connection", "close");
    requests += 1;
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "venice/claude-sonnet-4-5" }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as { port: number }).port;
  try {
    writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-testkey99\n");
    writeFileSync(
      join(root, "pool.json"),
      JSON.stringify({
        enabled: true,
        proxyUrl: `http://127.0.0.1:${port}`,
        monthlyCapUsd: 5,
        defaultModel: "venice/claude-sonnet-4-5",
      }),
    );
    await body(() => requests);
  } finally {
    server.close();
  }
}

describe("the status snapshot and the bots' status check share one proxy answer (R-16)", () => {
  it("the bots' status check reuses the snapshot's answer, so it makes no second request", async () => {
    await withStubProxy(async (requests) => {
      await probePoolProxy();
      const afterSnapshot = requests();
      await probePoolStatus();
      expect(requests()).toBe(afterSnapshot);
    });
  }, 30_000);

  it("a forced status refresh asks the proxy again", async () => {
    await withStubProxy(async (requests) => {
      await probePoolProxy();
      const afterSnapshot = requests();
      await probePoolStatus({ fresh: true });
      expect(requests()).toBeGreaterThan(afterSnapshot);
    });
  }, 30_000);
});
