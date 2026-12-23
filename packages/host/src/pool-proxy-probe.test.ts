import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { probePoolProxy } from "./pool-runtime.js";

// The proxy check must never wait on Venice. Venice's inventory here never answers, so a call to it would hang.
const venice = vi.hoisted(() => ({ hang: false }));
vi.mock("./venice-featured.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-featured.js")>()),
  fetchVeniceLiveInventory: () =>
    venice.hang ? new Promise<never>(() => {}) : Promise.resolve(null),
}));

const KEY = "sk-iris-proxy-probe";
const dirs: string[] = [];
const servers: Server[] = [];
const savedHome = process.env.IRIS_HOME;

afterEach(async () => {
  venice.hang = false;
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  await Promise.all(
    servers.splice(0).map(
      (srv) =>
        new Promise<void>((resolve) => {
          srv.closeAllConnections();
          srv.close(() => resolve());
        }),
    ),
  );
  // Windows can hold a file in the temp folder for a moment after a test ends; retry instead of failing on EPERM.
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** A stand-in LiteLLM proxy on a free local port. `answer` picks each reply from the request's auth header. */
function startProxy(
  answer: (auth: string | undefined) => { status: number; body?: string },
): Promise<string> {
  return new Promise((resolve) => {
    const srv = createServer((req, res) => {
      // Close each connection after its answer, so a kept-alive socket is never reused.
      res.setHeader("connection", "close");
      const reply = answer(req.headers.authorization);
      res.writeHead(reply.status, { "content-type": "application/json" });
      res.end(reply.body ?? "{}");
    });
    servers.push(srv);
    srv.listen(0, "127.0.0.1", () => {
      resolve(`http://127.0.0.1:${(srv.address() as { port: number }).port}`);
    });
  });
}

/** An address that nothing listens on: a port that was just taken and released. */
function closedProxyUrl(): Promise<string> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(`http://127.0.0.1:${port}`));
    });
  });
}

/** Points Iris at a fresh home folder that holds these files. */
function useHome(files: Record<string, string>): void {
  const root = mkdtempSync(join(tmpdir(), "iris-proxy-probe-"));
  dirs.push(root);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  process.env.IRIS_HOME = root;
}

function poolFile(proxyUrl: string, enabled = true): string {
  return JSON.stringify({
    enabled,
    proxyUrl,
    pools: ["venice"],
    defaultModel: "venice/claude-sonnet-5-5",
    monthlyCapUsd: 25,
  });
}

const envFile = `LITELLM_MASTER_KEY=${KEY}\n`;

describe("probePoolProxy", () => {
  it("answers up from the proxy alone, even while Venice never answers", async () => {
    const url = await startProxy((auth) =>
      auth === `Bearer ${KEY}`
        ? { status: 200, body: JSON.stringify({ data: [] }) }
        : { status: 401 },
    );
    useHome({ "pool.json": poolFile(url), "litellm.env": envFile });
    venice.hang = true;
    const answer = await Promise.race([
      probePoolProxy(),
      new Promise<string>((resolve) => setTimeout(() => resolve("still waiting"), 1_000)),
    ]);
    expect(answer).toBe("up");
  });

  it("reports offline when nothing listens at the proxy address", async () => {
    useHome({ "pool.json": poolFile(await closedProxyUrl()), "litellm.env": envFile });
    expect(await probePoolProxy()).toBe("offline");
  });

  it("reports rejected when the proxy refuses the saved master key", async () => {
    const url = await startProxy(() => ({ status: 401 }));
    useHome({ "pool.json": poolFile(url), "litellm.env": envFile });
    expect(await probePoolProxy()).toBe("rejected");
  });

  it("reports error when the proxy answers with a server error", async () => {
    const url = await startProxy(() => ({ status: 500, body: "boom" }));
    useHome({ "pool.json": poolFile(url), "litellm.env": envFile });
    expect(await probePoolProxy()).toBe("error");
  });

  it("reports not_configured when there is no pool file", async () => {
    useHome({ "litellm.env": envFile });
    expect(await probePoolProxy()).toBe("not_configured");
  });

  it("reports timeout when the proxy accepts the request but never answers", async () => {
    // Holds each request open and never replies, so the probe's own wait runs out.
    const srv = createServer(() => {});
    servers.push(srv);
    const url = await new Promise<string>((resolve) => {
      srv.listen(0, "127.0.0.1", () => {
        resolve(`http://127.0.0.1:${(srv.address() as { port: number }).port}`);
      });
    });
    useHome({ "pool.json": poolFile(url), "litellm.env": envFile });
    expect(await probePoolProxy()).toBe("timeout");
  });

  it("reports not_configured when the pool is switched off", async () => {
    useHome({ "pool.json": poolFile("http://127.0.0.1:9", false), "litellm.env": envFile });
    expect(await probePoolProxy()).toBe("not_configured");
  });
});
