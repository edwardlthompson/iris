import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listInflightRuns, saveInflightRun } from "./inflight-runs.js";
import { probePoolStatus, runPoolTurn } from "./pool-runtime.js";

// Rule R-01 (docs/IRIS_RULES.md): a turn that is running is visible in the in-flight registry, so a stop or restart
// check can rely on it. Rule R-02: a failed write of safety state is reported, never dropped without a trace.

// The live Venice inventory is a network call. Tests answer it locally instead.
const venice = vi.hoisted(() => ({ live: null as null | Record<string, unknown> }));
vi.mock("./venice-featured.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-featured.js")>()),
  fetchVeniceLiveInventory: async () => venice.live,
}));

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;
const savedKey = process.env.LITELLM_MASTER_KEY;
const savedVeniceKey = process.env.VENICE_API_KEY;

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVeniceKey === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVeniceKey;
  venice.live = null;
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/**
 * A stand-in LiteLLM proxy: answers the model list and one chat completion, then closes each connection.
 * `onChat` runs when the turn asks the model for its answer, which is inside the step loop, after the step's save.
 */
function startStubProxy(onChat: () => void): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    res.setHeader("connection", "close");
    if (req.headers.authorization !== "Bearer sk-iris-testkey99") {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "venice/claude-sonnet-4-5" }] }));
      return;
    }
    if (req.url === "/v1/chat/completions") {
      onChat();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "venice/claude-sonnet-4-5",
          choices: [{ message: { content: "pong" } }],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as { port: number }).port;
      resolve({ server, url: `http://127.0.0.1:${port}` });
    }),
  );
}

describe("in-flight run registry", () => {
  it("lists a live turn while it runs, and removes it when the turn ends", async () => {
    const root = mkdtempSync(join(tmpdir(), "iris-inflight-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    delete process.env.LITELLM_MASTER_KEY;
    delete process.env.VENICE_API_KEY;
    // What the registry held each time the model was asked for an answer, i.e. while the turn was running.
    const duringRun: string[][] = [];
    const { server, url } = await startStubProxy(() => {
      duringRun.push(listInflightRuns().map((r) => r.id));
    });
    try {
      writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-testkey99\n");
      writeFileSync(
        join(root, "pool.json"),
        JSON.stringify({
          enabled: true,
          proxyUrl: url,
          monthlyCapUsd: 5,
          defaultModel: "venice/claude-sonnet-4-5",
        }),
      );
      await vi.waitFor(
        async () => {
          expect((await probePoolStatus({ fresh: true })).connected).toBe(true);
        },
        { timeout: 15_000 },
      );

      await runPoolTurn("hello", "pool:venice/claude-sonnet-4-5", {
        cwd: root,
        chatKey: "unified",
        inflightId: "inflight-live-test",
      });
      expect(duringRun.length, "the model was never asked for an answer").toBeGreaterThan(0);
      expect(
        duringRun.some((ids) => ids.includes("inflight-live-test")),
        `while the turn ran, the registry held [${duringRun.map((ids) => ids.join("|")).join(" ; ")}]`,
      ).toBe(true);
      expect(listInflightRuns().map((r) => r.id)).not.toContain("inflight-live-test");
    } finally {
      server.close();
    }
  }, 60_000);

  it("reports a registry write that fails, instead of dropping it silently", () => {
    const root = mkdtempSync(join(tmpdir(), "iris-inflight-"));
    dirs.push(root);
    // The registry folder would sit under a file, so the write cannot succeed.
    const blocker = join(root, "not-a-folder");
    writeFileSync(blocker, "a file where the registry folder should be");
    process.env.IRIS_HOME = join(blocker, "home");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() =>
        saveInflightRun({
          id: "blocked-run",
          chatKey: "unified",
          repoPath: root,
          prompt: "p",
          stepsCompleted: [],
          updatedAt: new Date().toISOString(),
        }),
      ).not.toThrow();
      const logged = errors.mock.calls.map((call) => call.join(" ")).join("\n");
      expect(logged).toMatch(/in-flight run registry/i);
    } finally {
      errors.mockRestore();
    }
  });
});
